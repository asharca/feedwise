package top.ashark.feedwise.ui

import android.os.Build
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.dynamicDarkColorScheme
import androidx.compose.material3.dynamicLightColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext

/** For icons. As text on a light background it is too pale; use [highlight]. */
val Starred = Color(0xFFF59E0B)

val rising: Color @Composable get() = if (isSystemInDarkTheme()) Color(0xFF34D399) else Color(0xFF047857)
val falling: Color @Composable get() = if (isSystemInDarkTheme()) Color(0xFFFB7185) else Color(0xFFBE123C)
val highlight: Color @Composable get() = if (isSystemInDarkTheme()) Color(0xFFFBBF24) else Color(0xFFB45309)

private val light = lightColorScheme(
    primary = Color(0xFF005CB8),
    onPrimary = Color.White,
    primaryContainer = Color(0xFFD6E3FF),
    onPrimaryContainer = Color(0xFF001B3D),
    secondaryContainer = Color(0xFFDAE2F9),
    onSecondaryContainer = Color(0xFF131C2B),
)
private val dark = darkColorScheme(
    primary = Color(0xFFA9C7FF),
    onPrimary = Color(0xFF003062),
    primaryContainer = Color(0xFF00468A),
    onPrimaryContainer = Color(0xFFD6E3FF),
    secondaryContainer = Color(0xFF3E4759),
    onSecondaryContainer = Color(0xFFDAE2F9),
)

@Composable
fun FeedwiseTheme(content: @Composable () -> Unit) {
    val isDark = isSystemInDarkTheme()
    val colors = when {
        Build.VERSION.SDK_INT < 31 -> if (isDark) dark else light
        isDark -> dynamicDarkColorScheme(LocalContext.current)
        else -> dynamicLightColorScheme(LocalContext.current)
    }
    MaterialTheme(colors, content = content)
}
