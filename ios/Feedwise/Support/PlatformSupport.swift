import SwiftUI
#if os(iOS)
import UIKit
#elseif os(macOS)
import AppKit
#endif

// MARK: - Semantic Colors

extension Color {
    static var fwSecondaryBackground: Color {
        #if os(iOS)
        Color(.secondarySystemBackground)
        #elseif os(macOS)
        // The control background is the same white as the window, which hid cards and bubbles.
        Color.primary.opacity(0.06)
        #endif
    }

    /// System green, red and orange are too light to read as small text on white.
    static let fwRising = fwAdaptive(light: 0x047857, dark: 0x34D399)
    static let fwFalling = fwAdaptive(light: 0xBE123C, dark: 0xFB7185)
    static let fwWarning = fwAdaptive(light: 0xB45309, dark: 0xFBBF24)

    private static func fwAdaptive(light: Int, dark: Int) -> Color {
        func component(_ hex: Int, _ shift: Int) -> CGFloat { CGFloat((hex >> shift) & 0xFF) / 255 }
        #if os(iOS)
        return Color(uiColor: UIColor { traits in
            let hex = traits.userInterfaceStyle == .dark ? dark : light
            return UIColor(red: component(hex, 16), green: component(hex, 8), blue: component(hex, 0), alpha: 1)
        })
        #elseif os(macOS)
        return Color(nsColor: NSColor(name: nil) { appearance in
            let hex = appearance.bestMatch(from: [.aqua, .darkAqua]) == .darkAqua ? dark : light
            return NSColor(srgbRed: component(hex, 16), green: component(hex, 8), blue: component(hex, 0), alpha: 1)
        })
        #endif
    }

    static var fwTertiaryFill: Color {
        #if os(iOS)
        Color(.tertiarySystemFill)
        #elseif os(macOS)
        Color.primary.opacity(0.08)
        #endif
    }
}

// MARK: - Toolbar Placements

extension ToolbarItemPlacement {
    static var fwTrailing: ToolbarItemPlacement {
        #if os(iOS)
        .topBarTrailing
        #elseif os(macOS)
        .primaryAction
        #endif
    }
}

// MARK: - Clipboard & External Browser

enum PlatformClipboard {
    static func copy(_ text: String) {
        #if os(iOS)
        UIPasteboard.general.string = text
        #elseif os(macOS)
        let pasteboard = NSPasteboard.general
        pasteboard.clearContents()
        pasteboard.setString(text, forType: .string)
        #endif
    }
}

enum PlatformURLOpener {
    @MainActor
    static func open(_ url: URL) {
        #if os(iOS)
        UIApplication.shared.open(url)
        #elseif os(macOS)
        NSWorkspace.shared.open(url)
        #endif
    }
}

// MARK: - View Modifiers

extension View {
    @ViewBuilder
    func fwInlineNavigationTitle() -> some View {
        #if os(iOS)
        self.navigationBarTitleDisplayMode(.inline)
        #else
        self
        #endif
    }

    @ViewBuilder
    func fwNavigationBarHidden(_ hidden: Bool) -> some View {
        #if os(iOS)
        self.navigationBarHidden(hidden)
        #else
        self
        #endif
    }

    @ViewBuilder
    func fwInsetGroupedListStyle() -> some View {
        #if os(iOS)
        self.listStyle(.insetGrouped)
        #elseif os(macOS)
        self.listStyle(.inset)
        #endif
    }

    /// A button that is the whole list row. macOS would otherwise draw a push button around it.
    @ViewBuilder
    func fwRowButton() -> some View {
        #if os(iOS)
        self
        #elseif os(macOS)
        self.buttonStyle(.plain)
        #endif
    }

    /// Gives a small control the 44 points a finger needs without drawing it any larger.
    @ViewBuilder
    func fwTouchTarget() -> some View {
        #if os(iOS)
        self.frame(minWidth: 44, minHeight: 44).contentShape(Rectangle())
        #else
        self.contentShape(Rectangle())
        #endif
    }

    /// The filled box around a text field that draws no border of its own.
    func fwField() -> some View {
        textFieldStyle(.plain)
            .padding(12)
            .background(Color.fwSecondaryBackground, in: RoundedRectangle(cornerRadius: 12))
    }

    /// Text that reads as a link and performs an action.
    @ViewBuilder
    func fwLinkButton() -> some View {
        #if os(iOS)
        self.buttonStyle(.borderless)
        #elseif os(macOS)
        self.buttonStyle(.link)
        #endif
    }

    @ViewBuilder
    func fwURLInput() -> some View {
        #if os(iOS)
        self
            .keyboardType(.URL)
            .textInputAutocapitalization(.never)
            .autocorrectionDisabled()
        #else
        self.autocorrectionDisabled()
        #endif
    }

    @ViewBuilder
    func fwEmailInput() -> some View {
        #if os(iOS)
        self
            .keyboardType(.emailAddress)
            .textInputAutocapitalization(.never)
            .autocorrectionDisabled()
        #else
        self.autocorrectionDisabled()
        #endif
    }

    @ViewBuilder
    func fwNoAutoCap() -> some View {
        #if os(iOS)
        self
            .textInputAutocapitalization(.never)
            .autocorrectionDisabled()
        #else
        self.autocorrectionDisabled()
        #endif
    }

    @ViewBuilder
    func fwWebBrowserSheet(item: Binding<IdentifiableURL?>) -> some View {
        #if os(iOS)
        self.sheet(item: item) { target in
            SafariView(url: target.url)
                .ignoresSafeArea()
        }
        #elseif os(macOS)
        self.onChange(of: item.wrappedValue?.id) { _, _ in
            guard let target = item.wrappedValue else { return }
            NSWorkspace.shared.open(target.url)
            item.wrappedValue = nil
        }
        #endif
    }
}
