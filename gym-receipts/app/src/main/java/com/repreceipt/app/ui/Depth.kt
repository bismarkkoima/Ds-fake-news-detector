package com.repreceipt.app.ui

import android.content.Context
import android.graphics.Paint
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.provider.Settings
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.*
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathOperation
import androidx.compose.ui.graphics.asAndroidPath
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.LifecycleResumeEffect
import com.repreceipt.app.pretty
import java.time.YearMonth
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlin.math.abs

/** How far the phone is tipped from the way it is being held, from -1 to 1 on each axis. */
val LocalTilt = staticCompositionLocalOf<State<Offset>> { mutableStateOf(Offset.Zero) }

@Composable
fun rememberTilt(): State<Offset> {
    val context = LocalContext.current
    val tilt = remember { mutableStateOf(Offset.Zero) }
    LifecycleResumeEffect(Unit) {
        val still = Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f
        val sensors = context.getSystemService(Context.SENSOR_SERVICE) as SensorManager
        val sensor = if (still) null else sensors.getDefaultSensor(Sensor.TYPE_GRAVITY) ?: sensors.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)
        val listener = object : SensorEventListener {
            var rest: Offset? = null
            override fun onSensorChanged(e: SensorEvent) {
                val now = Offset(e.values[0], e.values[1])
                // The resting pose drifts toward the current one, so any grip settles to level.
                val r = (rest ?: now).let { it + (now - it) * .012f }
                rest = r
                val aim = Offset(((r.x - now.x) / 4f).coerceIn(-1f, 1f), ((now.y - r.y) / 4f).coerceIn(-1f, 1f))
                val next = tilt.value + (aim - tilt.value) * .14f
                if (abs(next.x - tilt.value.x) + abs(next.y - tilt.value.y) > .004f) tilt.value = next
            }
            override fun onAccuracyChanged(s: Sensor?, a: Int) = Unit
        }
        if (sensor != null) sensors.registerListener(listener, sensor, SensorManager.SENSOR_DELAY_GAME)
        if (still) tilt.value = Offset.Zero
        onPauseOrDispose { sensors.unregisterListener(listener) }
    }
    return tilt
}

/** Turns the element in space as the phone tips. */
@Composable
fun Modifier.tilted(degrees: Float): Modifier {
    val tilt = LocalTilt.current
    return graphicsLayer {
        rotationY = tilt.value.x * degrees
        rotationX = tilt.value.y * degrees
        cameraDistance = 14f
    }
}

val GlassSide = listOf(Color(0xFF59646E), Color(0xFF20272D), Color(0xFF141A1F), Color(0xFF47525B))

/** Gives a rounded element thickness: a lit side wall below it and a soft shadow on whatever is behind. */
fun Modifier.slab(depth: Dp, radius: Dp, side: List<Color> = GlassSide, shadow: Boolean = true): Modifier = drawWithCache {
    val d = depth.toPx()
    val corner = CornerRadius(radius.toPx().coerceAtMost(size.minDimension / 2))
    val face = Path().apply { addRoundRect(RoundRect(Rect(Offset.Zero, size), corner)) }
    val body = Path().apply {
        addRoundRect(RoundRect(Rect(0f, 0f, size.width, size.height + d), corner))
    }
    val wall = Path().apply { op(body, face, PathOperation.Difference) }
    val brush = Brush.horizontalGradient(side)
    val shade = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.Black.toArgb()
        setShadowLayer(22.dp.toPx(), 0f, 12.dp.toPx(), Color.Black.copy(alpha = .6f).toArgb())
    }
    onDrawBehind {
        if (shadow) clipPath(body, androidx.compose.ui.graphics.ClipOp.Difference) {
            drawIntoCanvas { it.nativeCanvas.drawPath(body.asAndroidPath(), shade) }
        }
        drawPath(wall, brush)
        // Bright line where the face meets the wall
        clipPath(wall) { drawPath(face, Color.White.copy(alpha = .35f), style = Stroke(2.dp.toPx())) }
    }
}

/**
 * Income by month as glass towers on a plinth. Every tower stands on one level line and has the same
 * footprint, so front-face heights compare fairly in spite of the depth.
 */
@Composable
fun IncomeTowers(
    months: List<Pair<YearMonth, Long>>, selected: YearMonth, describe: (Long) -> String, onPick: (YearMonth) -> Unit, modifier: Modifier = Modifier,
) {
    val tilt = LocalTilt.current
    val peak = months.maxOf { it.second }.coerceAtLeast(1)
    val heights = months.map { (m, v) ->
        key(m) { animateFloatAsState(v.toFloat() / peak, spring(dampingRatio = .7f, stiffness = 140f), label = "tower") }
    }
    Box(modifier.fillMaxWidth().height(178.dp)) {
        Canvas(Modifier.fillMaxSize()) {
            val turn = tilt.value
            val dx = (15.dp.toPx() * (1f + turn.x * .7f))
            val dy = (11.dp.toPx() * (1f + turn.y * .5f))
            val label = 34.dp.toPx()
            val base = size.height - label
            val room = base - dy - 6.dp.toPx()
            val slot = (size.width - dx) / months.size
            val wide = (slot * .56f).coerceAtMost(46.dp.toPx())

            plinth(base, dx, dy, label)
            months.forEachIndexed { i, (m, v) ->
                val h = if (v == 0L) 3.dp.toPx() else (room * heights[i].value).coerceAtLeast(6.dp.toPx())
                tower(slot * i + (slot - wide) / 2, base - 3.dp.toPx(), wide, h, dx * .8f, dy * .8f, m == selected)
            }
        }
        Row(Modifier.fillMaxSize().padding(end = 15.dp)) {
            months.forEach { (m, v) ->
                val on = m == selected
                Box(
                    Modifier.weight(1f).fillMaxHeight()
                        .clickable(remember { MutableInteractionSource() }, null, role = Role.Button) { onPick(m) }
                        .semantics(mergeDescendants = true) { contentDescription = "${m.pretty()}, ${describe(v)}"; this.selected = on },
                    contentAlignment = Alignment.BottomCenter,
                ) {
                    Text(
                        m.format(DateTimeFormatter.ofPattern("MMM", Locale.ENGLISH)), Modifier.height(34.dp).wrapContentHeight(),
                        style = MaterialTheme.typography.labelMedium, color = if (on) Color.White else Dust,
                    )
                }
            }
        }
    }
}

private fun quad(a: Offset, b: Offset, c: Offset, d: Offset) = Path().apply {
    moveTo(a.x, a.y); lineTo(b.x, b.y); lineTo(c.x, c.y); lineTo(d.x, d.y); close()
}

private fun DrawScope.plinth(base: Float, dx: Float, dy: Float, front: Float) {
    val w = size.width - dx
    val top = quad(Offset(0f, base), Offset(dx, base - dy * 1.5f), Offset(w + dx, base - dy * 1.5f), Offset(w, base))
    val side = quad(Offset(w, base), Offset(w + dx, base - dy * 1.5f), Offset(w + dx, base + front - dy * 1.5f), Offset(w, base + front))
    drawPath(top, Brush.verticalGradient(listOf(Color(0xE62B343B), Color(0xE6404B54)), base - dy * 1.5f, base))
    drawPath(side, Color(0xF20E1317))
    drawRect(Brush.verticalGradient(listOf(Color(0xE6222A31), Color(0xE6161C21)), base, base + front), Offset(0f, base), Size(w, front))
    drawLine(Color.White.copy(alpha = .55f), Offset(0f, base), Offset(w, base), 1.2.dp.toPx())
    drawLine(Color.White.copy(alpha = .25f), Offset(w, base), Offset(w + dx, base - dy * 1.5f), 1.dp.toPx())
}

private fun DrawScope.tower(x: Float, base: Float, w: Float, h: Float, dx: Float, dy: Float, on: Boolean) {
    val top = base - h
    val tone = if (on) PlateRed else Color(0xFFB9C7D1)
    val dense = if (on) 1f else .55f
    val line = 1.dp.toPx()
    // Shadow falling across the plinth
    drawPath(quad(Offset(x + w, base), Offset(x + w + dx * 1.7f, base - dy * .5f), Offset(x + w + dx * 1.7f, base - dy), Offset(x + dx, base - dy)), Color.Black.copy(alpha = .35f))
    // Side wall, in shade
    drawPath(
        quad(Offset(x + w, base), Offset(x + w + dx, base - dy), Offset(x + w + dx, top - dy), Offset(x + w, top)),
        Brush.verticalGradient(listOf(mix(tone, .42f).copy(alpha = dense), mix(tone, .22f).copy(alpha = dense)), top - dy, base),
    )
    // Front, clearer toward the foot like tinted glass
    drawRect(
        Brush.verticalGradient(listOf(tone.copy(alpha = .92f * dense), tone.copy(alpha = .55f * dense)), top, base),
        Offset(x, top), Size(w, h),
    )
    // Reflection streak
    if (h > w * .6f) drawPath(
        quad(Offset(x + w * .16f, top), Offset(x + w * .34f, top), Offset(x + w * .22f, base), Offset(x + w * .04f, base)),
        Brush.verticalGradient(listOf(Color.White.copy(alpha = .34f), Color.Transparent), top, base),
    )
    val lid = quad(Offset(x, top), Offset(x + dx, top - dy), Offset(x + w + dx, top - dy), Offset(x + w, top))
    drawPath(lid, if (on) Color(0xFFFF9C82) else Color(0xCCDDE6EC))
    drawPath(lid, Color.White.copy(alpha = .8f), style = Stroke(line))
    drawLine(Color.White.copy(alpha = .5f), Offset(x + w, top), Offset(x + w, base), line)
}

private fun mix(c: Color, k: Float) = Color(c.red * k, c.green * k, c.blue * k)
