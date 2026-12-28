package top.ashark.feedwise.reading

import kotlin.math.roundToInt

object ReadProgress {
    const val COMPLETE = 0.95
    private const val STARTED = 0.01

    /** Clamp to 0..1 and round to three decimals, which absorbs the noise of the server's 32-bit floats. */
    fun normalize(value: Double?): Double {
        if (value == null || !value.isFinite()) return 0.0
        return (value.coerceIn(0.0, 1.0) * 1000).roundToInt() / 1000.0
    }

    fun isFinished(saved: Double) = normalize(saved) >= COMPLETE

    /** Where to reopen an article, or 0 when it was barely begun or as good as finished. */
    fun resumeFrom(saved: Double?): Double =
        normalize(saved).takeIf { it >= STARTED && it < COMPLETE } ?: 0.0

    /** 1..94 for an article left midway, otherwise null. */
    fun percent(saved: Double?): Int? =
        resumeFrom(saved).takeIf { it > 0 }?.let { (it * 100).roundToInt().coerceIn(1, 94) }
}
