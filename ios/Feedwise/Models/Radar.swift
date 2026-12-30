import Foundation
import Observation

struct RadarFeedDTO: Decodable {
    var cards: [RadarCardDTO]
    let recommendations: [Recommendation]

    struct Recommendation: Decodable {
        let title, url, reason: String
    }
}

struct RadarCardDTO: Decodable {
    let key, title, topic, reason: String
    let kind: String?
    let heat: Double?
    let rising: Bool?
    let updatedAt: Date?
    let reports: [Report]
    let insight: Insight?
    var opened, reduced: Bool

    var isHighlight: Bool {
        kind == "event"
            || rising == true
            || (heat ?? 0) >= 15
            || (insight.map { $0.urgent || $0.importance >= 70 } ?? false)
    }

    struct Report: Decodable {
        let title, url, source: String
        let description: String?
    }

    struct Insight: Decodable {
        let summary, background, change, impact, uncertainty: String
        let discussion: String?
        let profile: String?
        let citations: [Int]
        let urgent, material: Bool
        let importance: Int
        let related: [String]
    }
}

enum RadarAction: String {
    case open, reduce, restore, dismiss
}

@MainActor
@Observable
final class RadarModel {
    private let apiClient: APIClient
    let batch: UUID?
    private(set) var feed: RadarFeedDTO?
    private(set) var expanded: String?
    private(set) var expired = false
    private(set) var errorMessage: String?
    private(set) var saving = false
    private var revision = 0
    private var refreshPending = false

    init(apiClient: APIClient, batch: UUID?) {
        self.apiClient = apiClient
        self.batch = batch
    }

    func refresh() async {
        if saving {
            refreshPending = true
            return
        }
        revision += 1
        let request = revision
        errorMessage = nil
        do {
            let result = try await apiClient.fetchRadar(batch: batch)
            guard revision == request, !Task.isCancelled else { return }
            let firstLoad = feed == nil
            expired = false
            feed = result
            if firstLoad, batch != nil, result.cards.count == 1 {
                await toggle(result.cards[0])
            } else if !result.cards.contains(where: { $0.key == expanded }) {
                expanded = nil
            }
        } catch {
            guard revision == request, !Task.isCancelled else { return }
            if case APIError.server(status: 404, message: _) = error, batch != nil {
                expired = true
                feed = nil
            } else {
                errorMessage = error.localizedDescription
            }
        }
    }

    func toggle(_ card: RadarCardDTO) async {
        guard !saving else { return }
        expanded = expanded == card.key ? nil : card.key
        if expanded != nil, !card.opened { await send(.open, for: card) }
    }

    func send(_ action: RadarAction, for card: RadarCardDTO) async {
        guard !saving, let index = feed?.cards.firstIndex(where: { $0.key == card.key }) else { return }
        saving = true
        revision += 1
        errorMessage = nil
        do {
            try await apiClient.sendRadarFeedback(key: card.key, action: action)
            switch action {
            case .open:
                feed?.cards[index].opened = true
            case .dismiss:
                feed?.cards.remove(at: index)
                expanded = nil
            case .reduce, .restore:
                if let indices = feed?.cards.indices {
                    for i in indices where feed?.cards[i].topic == card.topic {
                        feed?.cards[i].reduced = action == .reduce
                    }
                }
            }
        } catch {
            errorMessage = "同步失败，\(error.localizedDescription)"
        }
        saving = false
        if refreshPending {
            refreshPending = false
            await refresh()
        }
    }
}
