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
        Color(nsColor: .controlBackgroundColor)
        #endif
    }

    static var fwTertiaryBackground: Color {
        #if os(iOS)
        Color(.tertiarySystemBackground)
        #elseif os(macOS)
        Color(nsColor: .windowBackgroundColor)
        #endif
    }

    static var fwTertiaryFill: Color {
        #if os(iOS)
        Color(.tertiarySystemFill)
        #elseif os(macOS)
        Color.primary.opacity(0.08)
        #endif
    }

    static var fwSeparator: Color {
        #if os(iOS)
        Color(.separator)
        #elseif os(macOS)
        Color(nsColor: .separatorColor)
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

    static var fwLeading: ToolbarItemPlacement {
        #if os(iOS)
        .topBarLeading
        #elseif os(macOS)
        .navigation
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
    func fwMediumSheet() -> some View {
        #if os(iOS)
        self.presentationDetents([.medium])
        #elseif os(macOS)
        self.frame(minWidth: 420, minHeight: 220)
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
