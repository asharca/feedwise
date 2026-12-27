package top.ashark.feedwise.data

import kotlinx.serialization.Serializable

@Serializable
data class RadarFeed(val cards: List<RadarCard>, val recommendations: List<RadarRecommendation>)

@Serializable
data class RadarCard(
    val key: String,
    val title: String,
    val topic: String,
    val reason: String,
    val opened: Boolean,
    val reduced: Boolean,
    val rising: Boolean,
    val reports: List<RadarReport>,
    val insight: RadarInsight? = null,
)

@Serializable
data class RadarInsight(
    val summary: String,
    val background: String,
    val change: String,
    val impact: String,
    val uncertainty: String,
    val citations: List<Int>,
    val related: List<String>,
)

@Serializable
data class RadarReport(val title: String, val source: String, val url: String, val description: String? = null)

@Serializable
data class RadarRecommendation(val title: String, val url: String, val reason: String)

@Serializable
data class RadarNotification(val id: String, val title: String, val body: String, val deepLink: String)
