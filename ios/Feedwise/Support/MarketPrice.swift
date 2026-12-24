import Foundation

enum MarketPrice {
    static func text(_ value: Double, currency: String) -> String {
        let code = currency.uppercased()
        let symbol = switch code {
        case "CNY": "¥"
        case "USD": "$"
        // Told apart from the yuan, which shares its sign.
        case "JPY": "JP¥"
        case "HKD": "HK$"
        case "EUR": "€"
        default: "\(code) "
        }
        let digits = abs(value) >= 1000 ? 0 : abs(value) >= 1 ? 2 : 4
        let number = value.formatted(
            .number.precision(.fractionLength(digits)).locale(Locale(identifier: "en_US"))
        )
        return symbol + number
    }
}
