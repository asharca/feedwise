package top.ashark.feedwise.system

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.core.text.HtmlCompat
import java.util.Locale

/** Reads an article aloud, a sentence or so at a time: the engine limits its input and cannot pause. */
class SpeechPlayer(private val context: Context) {
    var articleId by mutableStateOf<String?>(null)
        private set
    var title by mutableStateOf("")
        private set
    var isPaused by mutableStateOf(false)
        private set
    var errorMessage by mutableStateOf<String?>(null)

    private val main = Handler(Looper.getMainLooper())
    private var engine: TextToSpeech? = null
    private var isReady = false
    private var parts = emptyList<String>()
    private var position = 0

    /** Tells callbacks of the current run from those of one that was stopped. */
    private var run = 0

    fun play(articleId: String, title: String, html: String) {
        stop()
        val text = HtmlCompat.fromHtml(html, HtmlCompat.FROM_HTML_MODE_COMPACT).toString().replace('\uFFFC', ' ')
        parts = split("$title。\n$text")
        this.articleId = articleId
        this.title = title
        errorMessage = null
        if (isReady) speak() else if (engine == null) start()
    }

    private fun start() {
        engine = TextToSpeech(context) { status -> main.post { didStart(status) } }
    }

    private fun didStart(status: Int) {
        val engine = engine ?: return
        if (status != TextToSpeech.SUCCESS || engine.setLanguage(Locale.SIMPLIFIED_CHINESE) < TextToSpeech.LANG_AVAILABLE) {
            engine.shutdown()
            this.engine = null
            stop()
            errorMessage = "系统没有可用的中文语音，请在系统设置中安装文字转语音引擎"
            return
        }
        engine.setOnUtteranceProgressListener(
            object : UtteranceProgressListener() {
                override fun onStart(id: String) = Unit
                override fun onDone(id: String) = finished(id)

                @Deprecated("Deprecated in Java")
                override fun onError(id: String) = finished(id)

                private fun finished(id: String) {
                    main.post { didFinishPart(id) }
                }
            },
        )
        isReady = true
        if (articleId != null && !isPaused) speak()
    }

    private fun speak() {
        val text = parts.getOrNull(position) ?: return stop()
        engine?.speak(text, TextToSpeech.QUEUE_FLUSH, null, "$run-$position")
    }

    private fun didFinishPart(id: String) {
        if (id != "$run-$position" || isPaused) return
        position++
        speak()
    }

    /** Resumes from the start of the part that was cut off. */
    fun togglePause() {
        isPaused = !isPaused
        run++
        if (isPaused) engine?.stop() else if (isReady) speak()
    }

    fun stop() {
        run++
        engine?.stop()
        articleId = null
        isPaused = false
        parts = emptyList()
        position = 0
    }

    companion object {
        private const val MAX_LENGTH = 300

        fun split(text: String): List<String> = text
            .split(Regex("""(?<=[。！？!?；;])|(?<=\.\s)|\n+"""))
            .map { it.trim() }
            .filter { part -> part.any { it.isLetterOrDigit() } }
            .flatMap { it.chunked(MAX_LENGTH) }
    }
}
