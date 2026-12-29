package com.repreceipt.app.ui

import androidx.compose.animation.Crossfade
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.spring
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Icon
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import com.repreceipt.app.*
import com.repreceipt.app.R
import java.time.LocalDate
import java.time.LocalDateTime

private class Tab(val route: String, val label: String, val icon: ImageVector)

private val TABS = listOf(Tab("home", "Home", Icons.Home), Tab("clients", "Clients", Icons.People), Tab("gym", "My gym", Icons.Gym))

@Composable
fun App(model: AppModel = viewModel()) {
    val books by model.books.collectAsStateWithLifecycle()
    val context = LocalContext.current
    val sharing = remember { Sharing(context) }
    val nav = rememberNavController()
    val entry by nav.currentBackStackEntryAsState()
    val route = entry?.destination?.route ?: "home"
    var today by remember { mutableStateOf(LocalDate.now()) }
    LifecycleResumeEffect(Unit) { today = LocalDate.now(); onPauseOrDispose { } }

    val photo = rememberBackdrop()
    val screen = rememberBackdrop()
    val image = when {
        !books.business.ready || route == "gym" -> R.drawable.photo_plates
        route.startsWith("client") -> R.drawable.photo_athlete
        else -> R.drawable.photo_barbell
    }

    CompositionLocalProvider(LocalContentColor provides Chalk, LocalBackdrop provides photo, LocalTilt provides rememberTilt()) {
        Box(Modifier.fillMaxSize().background(Ink)) {
            Box(Modifier.fillMaxSize().recordTo(screen)) {
                Crossfade(image, Modifier.fillMaxSize().recordTo(photo), label = "photo") { PhotoBackground(it) }
                if (!books.loaded) return@Box
                if (!books.business.ready) {
                    BusinessScreen(books.business, setup = true, onSave = model::saveBusiness)
                    return@Box
                }
                NavHost(nav, "home", Modifier.fillMaxSize()) {
                    composable("home") {
                        HomeScreen(books, today, { nav.navigate("receipt/$it") }, { nav.navigate("client/$it") }, { sharing.remind(it, books.business) })
                    }
                    composable("clients") { ClientsScreen(books, today, { nav.navigate("client/$it") }, model::saveClient) }
                    composable("gym") { BusinessScreen(books.business, setup = false, onSave = model::saveBusiness) }
                    composable("client/{id}", listOf(navArgument("id") { type = NavType.LongType })) { at ->
                        val id = at.arguments!!.getLong("id")
                        val row = books.clients.firstOrNull { it.client.id == id } ?: return@composable
                        ClientScreen(
                            row, books.payments.filter { it.clientId == id }, today, { nav.popBackStack() }, { nav.navigate("receipt/$it") },
                            { nav.navigate("pay?client=$id") }, { sharing.remind(row, books.business) }, model::saveClient,
                            { nav.popBackStack(); model.deleteClient(id) },
                        )
                    }
                    composable("receipt/{id}", listOf(navArgument("id") { type = NavType.LongType })) { at ->
                        val id = at.arguments!!.getLong("id")
                        val p = books.payments.firstOrNull { it.id == id } ?: return@composable
                        ReceiptScreen(
                            p, books.business, sharing, { nav.popBackStack() }, { nav.navigate("pay?payment=$id") },
                            { nav.popBackStack(); model.deletePayment(id) },
                        )
                    }
                    composable(
                        "pay?client={client}&payment={payment}",
                        listOf(
                            navArgument("client") { type = NavType.LongType; defaultValue = 0L },
                            navArgument("payment") { type = NavType.LongType; defaultValue = 0L },
                        ),
                    ) { at ->
                        val existing = at.arguments!!.getLong("payment").let { id -> books.payments.firstOrNull { it.id == id } }
                        val client = at.arguments!!.getLong("client").let { id -> books.clients.firstOrNull { it.client.id == id } }
                        val now = remember { LocalDateTime.now() }
                        PaymentForm(books, now, existing, client, { nav.popBackStack() }) { p ->
                            model.savePayment(p) { id ->
                                nav.popBackStack()
                                if (existing == null) nav.navigate("receipt/$id") { launchSingleTop = true }
                            }
                        }
                    }
                }
            }
            if (books.loaded && books.business.ready && TABS.any { it.route == route }) {
                BottomBar(
                    route, screen, Modifier.align(Alignment.BottomCenter),
                    onTab = { nav.navigate(it) { popUpTo("home") { saveState = true }; launchSingleTop = true; restoreState = true } },
                    onAdd = { nav.navigate("pay") { launchSingleTop = true } },
                )
            }
        }
    }
}

/** Floating glass bar. The highlight slides between tabs like a drop of liquid. */
@Composable
private fun BottomBar(route: String, backdrop: Backdrop, modifier: Modifier, onTab: (String) -> Unit, onAdd: () -> Unit) = Row(
    modifier.windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Bottom + WindowInsetsSides.Horizontal))
        .padding(horizontal = 20.dp, vertical = 18.dp).widthIn(max = 520.dp),
    horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically,
) {
    BoxWithConstraints(Modifier.weight(1f).height(68.dp).glass(34.dp, blur = 6.dp, bevel = 22.dp, depth = 8.dp, backdrop = backdrop).padding(5.dp)) {
        val width = maxWidth / TABS.size
        val x by animateDpAsState(width * TABS.indexOfFirst { it.route == route }, spring(dampingRatio = .68f, stiffness = 380f), label = "tab")
        Box(Modifier.offset(x = x).size(width, 58.dp).clip(CircleShape).background(Color(0x38FFFFFF)))
        Row(Modifier.fillMaxSize().selectableGroup()) {
            TABS.forEach { tab ->
                val on = tab.route == route
                val color by animateColorAsState(if (on) Color.White else Dust, label = "tab colour")
                Column(
                    Modifier.weight(1f).fillMaxHeight().clip(CircleShape).selectable(on, role = Role.Tab) { onTab(tab.route) },
                    Arrangement.Center, Alignment.CenterHorizontally,
                ) {
                    Icon(tab.icon, null, tint = color)
                    Text(tab.label, style = MaterialTheme.typography.labelSmall, color = color, maxLines = 1)
                }
            }
        }
    }
    Box(
        Modifier.size(68.dp).glass(34.dp, tint = PlateRed.copy(alpha = .86f), side = RedSide, blur = 6.dp, bevel = 22.dp, depth = 8.dp, backdrop = backdrop)
            .clickable(onClickLabel = "Record payment", role = Role.Button, onClick = onAdd),
        contentAlignment = Alignment.Center,
    ) { Icon(Icons.Add, "Record payment", Modifier.size(30.dp), tint = Ink) }
}
