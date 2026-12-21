import AVFoundation
import Foundation
import Observation

@MainActor
@Observable
final class SpeechPlayer: NSObject, AVSpeechSynthesizerDelegate {
    static let shared = SpeechPlayer()

    private let synthesizer = AVSpeechSynthesizer()

    private(set) var isPlaying = false
    private(set) var isPaused = false
    private(set) var currentArticleId: String?
    private(set) var currentLabel: String = ""
    var rateMultiplier: Float = 1.0

    private let availableRates: [Float] = [1.0, 1.25, 1.5]

    override init() {
        super.init()
        synthesizer.delegate = self
    }

    func play(articleId: String, title: String, text: String) {
        let cleaned = Self.stripHTML(text).trimmingCharacters(in: .whitespacesAndNewlines)
        guard !cleaned.isEmpty else { return }

        if currentArticleId == articleId && isPaused {
            synthesizer.continueSpeaking()
            isPaused = false
            isPlaying = true
            return
        }

        stop()

        #if os(iOS)
        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.playback, mode: .spokenAudio, options: [.duckOthers])
            try session.setActive(true)
        } catch {
            // Best-effort audio session activation.
        }
        #endif

        let utterance = AVSpeechUtterance(string: "\(title)。\(cleaned)")
        utterance.voice = AVSpeechSynthesisVoice(language: "zh-CN")
        utterance.rate = min(AVSpeechUtteranceMaximumSpeechRate, AVSpeechUtteranceDefaultSpeechRate * rateMultiplier)
        utterance.pitchMultiplier = 1.0

        currentArticleId = articleId
        currentLabel = title
        isPlaying = true
        isPaused = false
        synthesizer.speak(utterance)
    }

    func togglePause() {
        guard isPlaying else { return }
        if isPaused {
            synthesizer.continueSpeaking()
            isPaused = false
        } else {
            synthesizer.pauseSpeaking(at: .word)
            isPaused = true
        }
    }

    func cycleRate() {
        guard let idx = availableRates.firstIndex(of: rateMultiplier) else {
            rateMultiplier = 1.0
            return
        }
        rateMultiplier = availableRates[(idx + 1) % availableRates.count]
    }

    func stop() {
        if synthesizer.isSpeaking || synthesizer.isPaused {
            synthesizer.stopSpeaking(at: .immediate)
        }
        isPlaying = false
        isPaused = false
        currentArticleId = nil
        currentLabel = ""
    }

    nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
        Task { @MainActor in
            self.isPlaying = false
            self.isPaused = false
            self.currentArticleId = nil
        }
    }

    nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didCancel utterance: AVSpeechUtterance) {
        Task { @MainActor in
            self.isPlaying = false
            self.isPaused = false
        }
    }

    static func stripHTML(_ html: String) -> String {
        guard let regex = try? NSRegularExpression(pattern: "<[^>]+>", options: .caseInsensitive) else {
            return html
        }
        let range = NSRange(html.startIndex..., in: html)
        let stripped = regex.stringByReplacingMatches(in: html, options: [], range: range, withTemplate: " ")
        return stripped
            .replacingOccurrences(of: "&nbsp;", with: " ")
            .replacingOccurrences(of: "&amp;", with: "&")
            .replacingOccurrences(of: "&lt;", with: "<")
            .replacingOccurrences(of: "&gt;", with: ">")
            .replacingOccurrences(of: "&quot;", with: "\"")
            .replacingOccurrences(of: "&#39;", with: "'")
            .replacingOccurrences(of: "\\s+", with: " ", options: .regularExpression)
    }
}
