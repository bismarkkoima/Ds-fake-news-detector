package com.repreceipt.app.ui

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.addPathNodes
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import com.repreceipt.app.R

// Teal marks what you can act on. Plate colours only ever mean a client's payment status.
val Ink = Color(0xFF0C0F12)
val Chalk = Color(0xFFF4F1EC)
val Dust = Color(0xFFC3C8CD)
val Teal = Color(0xFF1FC9B6)
val PlateRed = Color(0xFFFF5A36)
val PlateGreen = Color(0xFF5BD68C)
val PlateYellow = Color(0xFFFFC73B)

// Sora throughout: bold for headlines and figures, lighter weights for reading.
val Display = FontFamily(Font(R.font.sora_display, FontWeight.Bold))
val Body = FontFamily(
    Font(R.font.sora_regular), Font(R.font.sora_medium, FontWeight.Medium),
    Font(R.font.sora_semibold, FontWeight.SemiBold),
)

private fun heavy(size: Int) =
    TextStyle(fontFamily = Display, fontWeight = FontWeight.Bold, fontSize = size.sp, lineHeight = (size * 1.1).sp, letterSpacing = (-0.025).em)

private fun text(size: Int, weight: FontWeight = FontWeight.Normal) =
    TextStyle(fontFamily = Body, fontWeight = weight, fontSize = size.sp, lineHeight = (size * 1.38).sp)

@Composable
fun AppTheme(content: @Composable () -> Unit) = MaterialTheme(
    colorScheme = darkColorScheme(
        primary = Teal, onPrimary = Ink, secondary = PlateYellow, onSecondary = Ink,
        secondaryContainer = Teal, onSecondaryContainer = Ink, tertiaryContainer = Teal, onTertiaryContainer = Ink,
        primaryContainer = Teal, onPrimaryContainer = Ink,
        background = Ink, onBackground = Chalk, surface = Color(0xFF171B20), onSurface = Chalk,
        surfaceVariant = Color(0xFF262C33), onSurfaceVariant = Dust,
        surfaceContainer = Color(0xFF1B2026), surfaceContainerHigh = Color(0xFF1F252B), surfaceContainerHighest = Color(0xFF2A3138),
        outline = Color(0xFF7C858E), outlineVariant = Color(0xFF3A424A), error = Color(0xFFFF8A73), onError = Ink,
    ),
    typography = Typography(
        displayLarge = heavy(44), displayMedium = heavy(36), displaySmall = heavy(29),
        headlineLarge = heavy(26), headlineMedium = heavy(22), headlineSmall = heavy(19),
        titleLarge = heavy(20), titleMedium = text(16, FontWeight.SemiBold), titleSmall = text(14, FontWeight.SemiBold),
        bodyLarge = text(15), bodyMedium = text(14), bodySmall = text(12),
        labelLarge = text(14, FontWeight.SemiBold), labelMedium = text(13, FontWeight.Medium), labelSmall = text(12, FontWeight.Medium),
    ),
    content = content,
)

private fun icon(path: String) = ImageVector.Builder(defaultWidth = 24.dp, defaultHeight = 24.dp, viewportWidth = 24f, viewportHeight = 24f)
    .addPath(addPathNodes(path), fill = SolidColor(Color.White)).build()

object Icons {
    val Home = icon("M10,20v-6h4v6h5v-8h3L12,3 2,12h3v8z")
    val People = icon("M16,11c1.66,0 2.99,-1.34 2.99,-3S17.66,5 16,5c-1.66,0 -3,1.34 -3,3s1.34,3 3,3zM8,11c1.66,0 2.99,-1.34 2.99,-3S9.66,5 8,5C6.34,5 5,6.34 5,8s1.34,3 3,3zM8,13c-2.33,0 -7,1.17 -7,3.5V19h14v-2.5c0,-2.33 -4.67,-3.5 -7,-3.5zM16,13c-0.29,0 -0.62,0.02 -0.97,0.05 1.16,0.84 1.97,1.97 1.97,3.45V19h6v-2.5c0,-2.33 -4.67,-3.5 -7,-3.5z")
    val Gym = icon("M3,17v2h6v-2H3zM3,5v2h10V5H3zM13,21v-2h8v-2h-8v-2h-2v6h2zM7,9v2H3v2h4v2h2V9H7zM21,13v-2H11v2h10zM15,9h2V7h4V5h-4V3h-2v6z")
    val Add = icon("M19,13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z")
    val Back = icon("M20,11H7.83l5.59,-5.59L12,4l-8,8 8,8 1.41,-1.41L7.83,13H20v-2z")
    val Print = icon("M19,8H5c-1.66,0 -3,1.34 -3,3v6h4v4h12v-4h4v-6c0,-1.66 -1.34,-3 -3,-3zM16,19H8v-5h8v5zM19,12c-0.55,0 -1,-0.45 -1,-1s0.45,-1 1,-1 1,0.45 1,1 -0.45,1 -1,1zM18,3H6v4h12V3z")
    val Save = icon("M19,9h-4V3H9v6H5l7,7 7,-7zM5,18v2h14v-2H5z")
    val Picture = icon("M21,19V5c0,-1.1 -0.9,-2 -2,-2H5c-1.1,0 -2,0.9 -2,2v14c0,1.1 0.9,2 2,2h14c1.1,0 2,-0.9 2,-2zM8.5,13.5l2.5,3.01L14.5,12l4.5,6H5l3.5,-4.5z")
    val Chat = icon("M20,2H4c-1.1,0 -2,0.9 -2,2v18l4,-4h14c1.1,0 2,-0.9 2,-2V4c0,-1.1 -0.9,-2 -2,-2z")
    val Edit = icon("M3,17.25V21h3.75L17.81,9.94l-3.75,-3.75L3,17.25zM20.71,7.04c0.39,-0.39 0.39,-1.02 0,-1.41l-2.34,-2.34c-0.39,-0.39 -1.02,-0.39 -1.41,0l-1.83,1.83 3.75,3.75 1.83,-1.83z")
    val Delete = icon("M6,19c0,1.1 0.9,2 2,2h8c1.1,0 2,-0.9 2,-2V7H6v12zM19,4h-3.5l-1,-1h-5l-1,1H5v2h14V4z")
    val Previous = icon("M15.41,7.41L14,6l-6,6 6,6 1.41,-1.41L10.83,12z")
    val Next = icon("M10,6L8.59,7.41 13.17,12l-4.58,4.59L10,18l6,-6z")
}
