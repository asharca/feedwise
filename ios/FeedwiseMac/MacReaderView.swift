#if os(macOS)
import SwiftUI
import WebKit

/// Hosts the shared web view. The container is disposable; the web view moves to the newest one.
private struct ReaderWebHost: NSViewRepresentable {
    let webView: WKWebView

    func makeNSView(context: Context) -> NSView {
        let container = NSView()
        webView.frame = container.bounds
        webView.autoresizingMask = [.width, .height]
        container.addSubview(webView)
        return container
    }

    func updateNSView(_ container: NSView, context: Context) {}
}

struct MacReaderView: View {
    @Bindable var reader: ArticleReader

    var body: some View {
        ZStack {
            ReaderWebHost(webView: reader.webView)
                .opacity(reader.article == nil ? 0 : 1)
            if reader.article == nil {
                ContentUnavailableView {
                    Label("选择一篇文章", systemImage: "doc.richtext")
                } description: {
                    Text("按空格键连续阅读未读文章，J / K 切换上下篇。")
                }
            } else if reader.isLoading {
                ProgressView().controlSize(.small)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(nsColor: .textBackgroundColor))
        .overlay(alignment: .top) { progressBar }
        .overlay(alignment: .bottom) {
            VStack(spacing: 8) {
                if let error = reader.errorMessage { errorBanner(error) }
                if let percent = reader.resumedPercent { resumeBanner(percent) }
                SpeechControls(reader: reader)
            }
            .padding(.bottom, 16)
            .animation(.easeOut(duration: 0.2), value: reader.resumedPercent)
            .animation(.easeOut(duration: 0.2), value: reader.errorMessage)
        }
    }

    private var progressBar: some View {
        GeometryReader { geometry in
            Rectangle()
                .fill(Color.accentColor)
                .frame(width: geometry.size.width * reader.progress)
        }
        .frame(height: 2)
        .opacity(reader.article == nil ? 0 : 1)
        .accessibilityLabel("阅读进度")
        .accessibilityValue("\(Int((reader.progress * 100).rounded()))%")
    }

    private func resumeBanner(_ percent: Int) -> some View {
        Banner {
            Text("已回到上次读到的 \(percent)%").foregroundStyle(.secondary).monospacedDigit()
            Button("从头阅读") { reader.restartFromTop() }.buttonStyle(.link)
        }
    }

    private func errorBanner(_ message: String) -> some View {
        Banner {
            Label(message, systemImage: "exclamationmark.triangle.fill").foregroundStyle(.orange).lineLimit(2)
            Button { reader.dismissError() } label: { Image(systemName: "xmark") }
                .buttonStyle(.borderless)
                .accessibilityLabel("关闭提示")
        }
    }
}

private struct Banner<Content: View>: View {
    @ViewBuilder let content: Content

    var body: some View {
        HStack(spacing: 10) { content }
            .font(.callout)
            .padding(.horizontal, 14)
            .padding(.vertical, 8)
            .background(.regularMaterial, in: Capsule())
            .overlay(Capsule().strokeBorder(.separator, lineWidth: 0.5))
            .transition(.move(edge: .bottom).combined(with: .opacity))
    }
}

private struct SpeechControls: View {
    let reader: ArticleReader
    private var player: SpeechPlayer { .shared }

    var body: some View {
        if player.isPlaying {
            Banner {
                Image(systemName: "waveform").foregroundStyle(Color.accentColor)
                Text(player.currentLabel).lineLimit(1).frame(maxWidth: 220)
                Button { player.togglePause() } label: {
                    Image(systemName: player.isPaused ? "play.fill" : "pause.fill")
                }
                .accessibilityLabel(player.isPaused ? "继续朗读" : "暂停朗读")
                Button { player.stop() } label: { Image(systemName: "stop.fill") }
                    .accessibilityLabel("停止朗读")
            }
            .buttonStyle(.borderless)
        }
    }
}

/// Typography controls, shared by the toolbar popover and the settings window.
struct ReaderStyleControls: View {
    @Bindable var reader: ArticleReader

    var body: some View {
        Picker("字体", selection: $reader.style.usesSerif) {
            Text("黑体").tag(false)
            Text("宋体").tag(true)
        }
        .pickerStyle(.segmented)
        LabeledContent("字号") {
            Stepper("\(Int(reader.style.fontSize))", value: $reader.style.fontSize, in: ReaderStyle.fontSizes, step: 1)
                .monospacedDigit()
        }
        LabeledContent("行距") {
            Slider(value: $reader.style.lineHeight, in: 1.4...2.1)
        }
        LabeledContent("版面宽度") {
            Slider(value: $reader.style.contentWidth, in: 520...1000)
        }
    }
}
#endif
