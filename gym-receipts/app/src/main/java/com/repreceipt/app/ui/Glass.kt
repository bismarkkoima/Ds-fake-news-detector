package com.repreceipt.app.ui

import android.graphics.RenderEffect
import android.graphics.RuntimeShader
import android.graphics.Shader
import android.os.Build
import androidx.annotation.RequiresApi
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asComposeRenderEffect
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.layer.GraphicsLayer
import androidx.compose.ui.graphics.layer.drawLayer
import androidx.compose.ui.graphics.rememberGraphicsLayer
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/** A recording of whatever is drawn behind the glass. */
class Backdrop(internal val layer: GraphicsLayer) {
    internal var origin by mutableStateOf(Offset.Zero)
}

@Composable
fun rememberBackdrop(): Backdrop {
    val layer = rememberGraphicsLayer()
    return remember(layer) { Backdrop(layer) }
}

val LocalBackdrop = compositionLocalOf<Backdrop?> { null }

/** Records this element's drawing so [glass] placed above it can bend it. */
fun Modifier.recordTo(backdrop: Backdrop) = this
    .onGloballyPositioned { backdrop.origin = it.positionInRoot() }
    .drawWithContent {
        backdrop.layer.record { this@drawWithContent.drawContent() }
        drawLayer(backdrop.layer)
    }

/**
 * Liquid glass. Android 13+ refracts the backdrop at the rim like a thick lens, Android 12 blurs it,
 * and older phones get a more solid tint so text stays readable.
 */
fun Modifier.glass(
    radius: Dp = 28.dp,
    tint: Color = Color(0x52101418),
    blur: Dp = 10.dp,
    bevel: Dp = 20.dp,
    depth: Dp = 6.dp,
    side: List<Color> = GlassSide,
    backdrop: Backdrop? = null,
): Modifier = composed {
    val source = backdrop ?: LocalBackdrop.current
    val lens = rememberGraphicsLayer()
    var position by remember { mutableStateOf(Offset.Zero) }
    val canBlur = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && source != null
    val fill = if (canBlur) tint else tint.copy(alpha = maxOf(tint.alpha, .86f))

    this
        .slab(depth, radius, side)
        .onGloballyPositioned { position = it.positionInRoot() }
        .clip(RoundedCornerShape(radius))
        .drawWithCache {
            val corner = radius.toPx().coerceAtMost(size.minDimension / 2)
            if (canBlur && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                lens.renderEffect = effect(size, corner, blur.toPx(), bevel.toPx()).asComposeRenderEffect()
            }
            val stroke = 1.2.dp.toPx()
            val rim = Brush.linearGradient(
                0f to Color.White.copy(alpha = .62f), .28f to Color.White.copy(alpha = .10f),
                .72f to Color.White.copy(alpha = .05f), 1f to Color.White.copy(alpha = .38f),
                start = Offset.Zero, end = Offset(size.width, size.height),
            )
            val sheen = Brush.verticalGradient(
                0f to Color.White.copy(alpha = .13f), 1f to Color.Transparent, endY = size.height.coerceAtMost(140.dp.toPx()),
            )
            onDrawWithContent {
                if (canBlur) {
                    val shift = source.origin - position
                    lens.record { translate(shift.x, shift.y) { drawLayer(source.layer) } }
                    drawLayer(lens)
                }
                drawRect(fill)
                drawRect(sheen)
                drawContent()
                drawRoundRect(
                    rim, Offset(stroke / 2, stroke / 2), Size(size.width - stroke, size.height - stroke),
                    CornerRadius(corner - stroke / 2), style = Stroke(stroke),
                )
            }
        }
}

@RequiresApi(Build.VERSION_CODES.S)
private fun effect(size: Size, corner: Float, blur: Float, bevel: Float): RenderEffect {
    val soft = RenderEffect.createBlurEffect(blur, blur, Shader.TileMode.CLAMP)
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return soft
    val shader = RuntimeShader(LENS).apply {
        setFloatUniform("size", size.width, size.height)
        setFloatUniform("corner", corner)
        setFloatUniform("bevel", bevel.coerceAtMost(size.minDimension / 2))
    }
    return RenderEffect.createChainEffect(RenderEffect.createRuntimeShaderEffect(shader, "content"), soft)
}

/** Bends light through a rounded rim, splitting red and blue slightly as real glass does. */
private const val LENS = """
uniform shader content;
uniform float2 size;
uniform float corner;
uniform float bevel;

float edge(float2 p) {
    float2 q = abs(p - size * 0.5) - size * 0.5 + corner;
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - corner;
}

half4 main(float2 p) {
    float d = edge(p);
    float t = clamp(1.0 + d / bevel, 0.0, 1.0);
    float2 g = float2(edge(p + float2(1, 0)) - edge(p - float2(1, 0)),
                      edge(p + float2(0, 1)) - edge(p - float2(0, 1)));
    float2 n = g / max(length(g), 0.001);
    float bend = (1.0 - sqrt(max(1.0 - t * t, 0.0))) * bevel * 1.9;
    float2 lo = float2(1.0);
    float2 hi = size - 1.0;
    half4 mid = content.eval(clamp(p - n * bend, lo, hi));
    half r = content.eval(clamp(p - n * bend * 0.86, lo, hi)).r;
    half b = content.eval(clamp(p - n * bend * 1.14, lo, hi)).b;
    float glint = pow(t, 5.0) * max(dot(n, normalize(float2(-0.6, -0.8))), 0.0);
    half3 c = half3(r, mid.g, b) * 1.12 + half(glint * 0.30);
    return half4(min(c, half3(1.0)), 1.0);
}
"""
