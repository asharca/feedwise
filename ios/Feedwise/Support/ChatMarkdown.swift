import Foundation

/// The parts of Markdown that models actually use in short answers.
enum ChatMarkdown {
    static func render(_ text: String) -> AttributedString {
        var result = AttributedString()
        for (index, line) in text.components(separatedBy: "\n").enumerated() {
            if index > 0 { result += AttributedString("\n") }
            result += render(line: line)
        }
        return result
    }

    private static func render(line: String) -> AttributedString {
        let indent = line.prefix { $0 == " " }
        let content = line.dropFirst(indent.count)
        let level = content.prefix { $0 == "#" }.count
        if (1...6).contains(level), content.dropFirst(level).first == " " {
            var heading = inline(String(content.dropFirst(level + 1)))
            heading.inlinePresentationIntent = .stronglyEmphasized
            return heading
        }
        if content.hasPrefix("- ") || content.hasPrefix("* ") {
            return AttributedString(indent + "• ") + inline(String(content.dropFirst(2)))
        }
        return AttributedString(String(indent)) + inline(String(content))
    }

    private static func inline(_ text: String) -> AttributedString {
        let options = AttributedString.MarkdownParsingOptions(interpretedSyntax: .inlineOnlyPreservingWhitespace)
        guard var parsed = try? AttributedString(markdown: text, options: options) else { return AttributedString(text) }
        // Answers quote text written by strangers: only web links may be tapped.
        for run in parsed.runs {
            if let scheme = run.link?.scheme?.lowercased(), scheme == "http" || scheme == "https" { continue }
            parsed[run.range].link = nil
        }
        return parsed
    }
}
