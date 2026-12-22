#if os(macOS)
import ImageIO
import SwiftUI

/// Small decoded images kept in memory, so list rows don't flash or decode again while scrolling.
enum ThumbnailCache {
    private static let cache: NSCache<NSString, NSImage> = {
        let cache = NSCache<NSString, NSImage>()
        cache.countLimit = 600
        return cache
    }()

    private static func key(_ url: URL, _ pixels: Int) -> NSString { "\(pixels) \(url.absoluteString)" as NSString }

    static func cached(_ url: URL, pixels: Int) -> NSImage? { cache.object(forKey: key(url, pixels)) }

    static func load(_ url: URL, pixels: Int) async -> NSImage? {
        guard let (data, _) = try? await URLSession.shared.data(from: url) else { return nil }
        let image = await Task.detached(priority: .utility) { decode(data, pixels: pixels) }.value
        if let image { cache.setObject(image, forKey: key(url, pixels)) }
        return image
    }

    private static func decode(_ data: Data, pixels: Int) -> NSImage? {
        guard let source = CGImageSourceCreateWithData(data as CFData, nil),
              let image = CGImageSourceCreateThumbnailAtIndex(source, 0, [
                  kCGImageSourceCreateThumbnailFromImageAlways: true,
                  kCGImageSourceCreateThumbnailWithTransform: true,
                  kCGImageSourceThumbnailMaxPixelSize: pixels,
              ] as CFDictionary)
        else { return NSImage(data: data) } // SVG favicons have no bitmap to scale down.
        return NSImage(cgImage: image, size: .zero)
    }
}

struct RemoteImage<Placeholder: View>: View {
    let url: URL?
    let pixels: Int
    @ViewBuilder let placeholder: Placeholder
    @State private var loaded: (url: URL, image: NSImage)?

    private var image: NSImage? {
        guard let url else { return nil }
        return loaded?.url == url ? loaded?.image : ThumbnailCache.cached(url, pixels: pixels)
    }

    var body: some View {
        ZStack {
            if let image {
                Image(nsImage: image).resizable().scaledToFill()
            } else {
                placeholder
            }
        }
        .task(id: url) {
            guard let url, image == nil, let image = await ThumbnailCache.load(url, pixels: pixels) else { return }
            loaded = (url, image)
        }
    }
}

struct FeedIcon: View {
    let feed: CachedFeed

    var body: some View {
        RemoteImage(url: (feed.signedIconUrl ?? feed.iconUrl).flatMap(URL.init(string:)), pixels: 32) {
            Text(feed.title.prefix(1))
                .font(.system(size: 10, weight: .semibold))
                .foregroundStyle(.secondary)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .background(.quaternary)
        }
        .frame(width: 16, height: 16)
        .clipShape(RoundedRectangle(cornerRadius: 4))
        .accessibilityHidden(true)
    }
}
#endif
