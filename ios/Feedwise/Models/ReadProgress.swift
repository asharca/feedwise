import Foundation

enum ReadProgressPolicy {
    static let completeThreshold: Double = 0.95
    static let minThreshold: Double = 0.01

    /// Clamp progress into [0, 1] and round to 3 decimals to absorb Postgres float32 noise.
    static func normalize(_ value: Double?) -> Double {
        guard let value, value.isFinite else { return 0 }
        let clamped = min(1.0, max(0.0, value))
        return (clamped * 1000.0).rounded() / 1000.0
    }

    /// Return the normalized ratio to restore on open, or 0 when unopened or >= 95% complete.
    static func resumeProgress(from saved: Double?) -> Double {
        let normalized = normalize(saved)
        if normalized < minThreshold || normalized >= completeThreshold {
            return 0
        }
        return normalized
    }

    /// Return 1...94 when the article is mid-read, otherwise nil.
    static func inProgressPercent(from saved: Double?) -> Int? {
        let resume = resumeProgress(from: saved)
        guard resume > 0 else { return nil }
        return min(94, max(1, Int((resume * 100.0).rounded())))
    }

    /// Compute normalized scroll progress safely across overscroll and short articles.
    static func scrollProgress(offsetY: Double, contentHeight: Double, viewportHeight: Double) -> Double {
        let maxOffset = contentHeight - viewportHeight
        guard maxOffset.isFinite, maxOffset > 0 else { return 0 }
        return normalize(offsetY / maxOffset)
    }
}
