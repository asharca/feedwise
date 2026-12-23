import ImageIO
import SwiftUI

#if os(macOS)
typealias PlatformImage = NSImage
#else
typealias PlatformImage = UIImage
#endif

/// Small decoded images kept in memory, so list rows don't flash or decode again while scrolling.
enum ThumbnailCache {
    private static let cache: NSCache<NSString, PlatformImage> = {
        let cache = NSCache<NSString, PlatformImage>()
        cache.countLimit = 600
        return cache
    }()

    private static func key(_ url: URL, _ pixels: Int) -> NSString { "\(pixels) \(url.absoluteString)" as NSString }

    static func cached(_ url: URL, pixels: Int) -> PlatformImage? { cache.object(forKey: key(url, pixels)) }

    static func load(_ url: URL, pixels: Int) async -> PlatformImage? {
        guard let (data, _) = try? await URLSession.shared.data(from: url) else { return nil }
        let image = await Task.detached(priority: .utility) { decode(data, pixels: pixels) }.value
        if let image { cache.setObject(image, forKey: key(url, pixels)) }
        return image
    }

    private static func decode(_ data: Data, pixels: Int) -> PlatformImage? {
        guard let source = CGImageSourceCreateWithData(data as CFData, nil),
              let image = CGImageSourceCreateThumbnailAtIndex(source, 0, [
                  kCGImageSourceCreateThumbnailFromImageAlways: true,
                  kCGImageSourceCreateThumbnailWithTransform: true,
                  kCGImageSourceThumbnailMaxPixelSize: pixels,
              ] as CFDictionary)
        else { return PlatformImage(data: data) } // SVG favicons have no bitmap to scale down.
        #if os(macOS)
        return NSImage(cgImage: image, size: .zero)
        #else
        return UIImage(cgImage: image)
        #endif
    }
}

struct RemoteImage<Placeholder: View>: View {
    let url: URL?
    let pixels: Int
    @ViewBuilder let placeholder: Placeholder
    @State private var loaded: (url: URL, image: PlatformImage)?

    private var image: PlatformImage? {
        guard let url else { return nil }
        return loaded?.url == url ? loaded?.image : ThumbnailCache.cached(url, pixels: pixels)
    }

    var body: some View {
        ZStack {
            if let image {
                #if os(macOS)
                Image(nsImage: image).resizable().scaledToFill()
                #else
                Image(uiImage: image).resizable().scaledToFill()
                #endif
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
    var size: CGFloat = 16

    var body: some View {
        RemoteImage(url: (feed.signedIconUrl ?? feed.iconUrl).flatMap(URL.init(string:)), pixels: Int(size * 3)) {
            Text(feed.title.prefix(1))
                .font(.system(size: size * 0.62, weight: .semibold))
                // Plain colors: hierarchical ones would pick up the tint of the label around the icon.
                .foregroundStyle(Color.secondary)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .background(Color.secondary.opacity(0.2))
        }
        .frame(width: size, height: size)
        .clipShape(RoundedRectangle(cornerRadius: size / 4))
        .accessibilityHidden(true)
    }
}
