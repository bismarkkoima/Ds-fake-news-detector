package com.repreceipt.app.ui

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.repreceipt.app.*
import java.time.LocalDate

/** Full-screen gym photo, darkened toward the bottom where the lists sit. */
@Composable
fun PhotoBackground(photo: Int, modifier: Modifier = Modifier) = Box(modifier.fillMaxSize().background(Ink)) {
    val tilt = LocalTilt.current
    Image(painterResource(photo), null, Modifier.fillMaxSize().graphicsLayer {
        scaleX = 1.09f; scaleY = 1.09f
        translationX = -tilt.value.x * 16.dp.toPx(); translationY = tilt.value.y * 16.dp.toPx()
    }, contentScale = ContentScale.Crop)
    Box(
        Modifier.fillMaxSize().background(
            Brush.verticalGradient(0f to Ink.copy(alpha = .62f), .32f to Ink.copy(alpha = .42f), .75f to Ink.copy(alpha = .80f), 1f to Ink.copy(alpha = .92f)),
        ),
    )
}

@Composable
fun Panel(modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) =
    Column(modifier.fillMaxWidth().tilted(5f).glass(depth = 11.dp).padding(20.dp), content = content)

private val RowSide = listOf(Color(0xFF39434B), Color(0xFF12171B), Color(0xFF2C353C))

/** List rows use a flat tint: blurring dozens of them while scrolling would drop frames. */
@Composable
fun ListRow(onClick: () -> Unit, content: @Composable RowScope.() -> Unit) = Row(
    Modifier.fillMaxWidth().padding(bottom = 5.dp).slab(5.dp, 20.dp, RowSide, shadow = false)
        .clip(RoundedCornerShape(20.dp)).background(Color(0xCC1A2026))
        .clickable(onClick = onClick).heightIn(min = 68.dp).padding(start = 16.dp, end = 12.dp, top = 10.dp, bottom = 10.dp),
    verticalAlignment = Alignment.CenterVertically, content = content,
)

@Composable
private fun pressScale(source: MutableInteractionSource): Float {
    val pressed by source.collectIsPressedAsState()
    val scale by animateFloatAsState(if (pressed) .94f else 1f, spring(dampingRatio = .45f, stiffness = 600f), label = "press")
    return scale
}

val RedSide = listOf(Color(0xFFC23A1C), Color(0xFF8A2510), Color(0xFFB23418))

@Composable
fun MainButton(text: String, icon: ImageVector? = null, modifier: Modifier = Modifier, enabled: Boolean = true, onClick: () -> Unit) {
    val source = remember { MutableInteractionSource() }
    val pressed by source.collectIsPressedAsState()
    val travel by animateFloatAsState(if (pressed || !enabled) 1f else 0f, spring(dampingRatio = .6f, stiffness = 900f), label = "travel")
    val face = if (enabled) Brush.verticalGradient(listOf(Color(0xFFFF7A5A), PlateRed)) else SolidColor(Color(0xFF39424A))
    // The face sinks into its housing when pressed.
    Box(
        modifier.clickable(source, null, enabled, role = Role.Button, onClick = onClick)
            .slab(8.dp, 20.dp, if (enabled) RedSide else RowSide).background(Color(0xFF16100E), RoundedCornerShape(20.dp)),
    ) {
        Row(
            Modifier.fillMaxWidth().graphicsLayer { translationY = travel * 6.dp.toPx() }.heightIn(min = 56.dp)
                .background(face, RoundedCornerShape(20.dp)).padding(horizontal = 18.dp),
            Arrangement.Center, Alignment.CenterVertically,
        ) {
            val ink = if (enabled) Ink else Dust
            if (icon != null) { Icon(icon, null, Modifier.size(22.dp), tint = ink); Spacer(Modifier.width(10.dp)) }
            Text(text, style = MaterialTheme.typography.titleMedium, color = ink)
        }
    }
}

@Composable
fun GlassIcon(icon: ImageVector, label: String, backdrop: Backdrop? = null, onClick: () -> Unit) {
    val source = remember { MutableInteractionSource() }
    val scale = pressScale(source)
    Box(
        Modifier.graphicsLayer { scaleX = scale; scaleY = scale }.size(48.dp)
            .glass(24.dp, blur = 5.dp, bevel = 14.dp, backdrop = backdrop)
            .clickable(source, ripple(), onClickLabel = label, role = Role.Button, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) { Icon(icon, label, tint = Chalk) }
}

@Composable
fun GlassAction(icon: ImageVector, label: String, modifier: Modifier = Modifier, onClick: () -> Unit) {
    val source = remember { MutableInteractionSource() }
    val scale = pressScale(source)
    Column(
        modifier.graphicsLayer { scaleX = scale; scaleY = scale }.heightIn(min = 72.dp).glass(22.dp, bevel = 16.dp)
            .clickable(source, ripple(), role = Role.Button, onClick = onClick).padding(vertical = 12.dp, horizontal = 6.dp),
        horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center,
    ) {
        Icon(icon, null, tint = Chalk)
        Spacer(Modifier.height(4.dp))
        Text(label, style = MaterialTheme.typography.labelLarge, color = Chalk, maxLines = 1)
    }
}

@Composable
fun Heading(text: String, modifier: Modifier = Modifier) =
    Text(text, modifier.semantics { heading() }, style = MaterialTheme.typography.headlineSmall, color = Chalk)

@Composable
fun TopBar(title: String, onBack: () -> Unit, actions: @Composable RowScope.() -> Unit = {}) = Row(
    Modifier.fillMaxWidth().padding(vertical = 8.dp), verticalAlignment = Alignment.CenterVertically,
    horizontalArrangement = Arrangement.spacedBy(12.dp),
) {
    GlassIcon(Icons.Back, "Back", onClick = onBack)
    Text(
        title, Modifier.weight(1f).semantics { heading() }, style = MaterialTheme.typography.headlineMedium,
        color = Chalk, maxLines = 1, overflow = TextOverflow.Ellipsis,
    )
    actions()
}

/** A weight plate seen side-on: its colour shows whether the client is paid up. */
@Composable
fun PlateMark(standing: Standing) {
    val color = when (standing) {
        Standing.PAID -> PlateGreen
        Standing.SOON -> PlateYellow
        Standing.LAPSED -> PlateRed
        Standing.NEW -> Color(0xFF8A939C)
    }
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(2.dp)) {
        Box(Modifier.size(6.dp, 38.dp).clip(RoundedCornerShape(2.dp)).background(color))
        Box(Modifier.size(4.dp, 24.dp).clip(RoundedCornerShape(2.dp)).background(color))
        Box(Modifier.size(5.dp, 4.dp).background(Color(0xFF8A939C)))
    }
    Spacer(Modifier.width(12.dp))
}

@Composable
fun PaymentRow(p: Payment, onClick: () -> Unit) = ListRow(onClick) {
    Column(Modifier.weight(1f)) {
        Text(p.clientName, style = MaterialTheme.typography.titleMedium, color = Chalk, maxLines = 1, overflow = TextOverflow.Ellipsis)
        Text(periodLabel(p.start, p.end), style = MaterialTheme.typography.bodySmall, color = Dust, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
    Spacer(Modifier.width(12.dp))
    Column(horizontalAlignment = Alignment.End) {
        Text(money(p.currency, p.amount), style = MaterialTheme.typography.titleMedium, color = Chalk, maxLines = 1)
        Text(p.paid.toLocalDate().pretty(), style = MaterialTheme.typography.bodySmall, color = Dust)
    }
}

@Composable
fun ClientLine(row: ClientRow, today: LocalDate, onRemind: (() -> Unit)? = null, onClick: () -> Unit) = ListRow(onClick) {
    PlateMark(standing(row.paidUntil, today))
    Column(Modifier.weight(1f)) {
        Text(row.client.name, style = MaterialTheme.typography.titleMedium, color = Chalk, maxLines = 1, overflow = TextOverflow.Ellipsis)
        Text(standingText(row.paidUntil, today), style = MaterialTheme.typography.bodySmall, color = Dust)
    }
    if (onRemind != null) TextButton(onRemind) { Text("Remind") }
}

@Composable
fun Field(
    label: String, value: String, onChange: (String) -> Unit, modifier: Modifier = Modifier,
    keyboard: KeyboardType = KeyboardType.Text, words: Boolean = false, error: String? = null,
    hint: String? = null, limit: Int = 60, single: Boolean = true,
) = TextField(
    value, { onChange(it.take(limit)) }, modifier.fillMaxWidth(),
    label = { Text(label) }, singleLine = single, isError = error != null,
    supportingText = (error ?: hint)?.let { { Text(it) } }, shape = RoundedCornerShape(18.dp),
    keyboardOptions = KeyboardOptions(
        keyboardType = keyboard,
        capitalization = if (words) KeyboardCapitalization.Words else KeyboardCapitalization.Sentences,
    ),
    colors = TextFieldDefaults.colors(
        unfocusedContainerColor = Color(0x8C0A0D10), focusedContainerColor = Color(0xA60A0D10), errorContainerColor = Color(0x80000000),
        unfocusedIndicatorColor = Color.Transparent, focusedIndicatorColor = Color.Transparent,
        errorIndicatorColor = Color.Transparent, unfocusedLabelColor = Dust,
        unfocusedSupportingTextColor = Dust, focusedSupportingTextColor = Dust,
    ),
)

@Composable
fun Confirm(title: String, text: String, action: String, onDismiss: () -> Unit, onConfirm: () -> Unit) = AlertDialog(
    onDismissRequest = onDismiss, title = { Text(title) }, text = { Text(text) },
    confirmButton = { TextButton({ onDismiss(); onConfirm() }) { Text(action) } },
    dismissButton = { TextButton(onDismiss) { Text("Cancel") } },
)
