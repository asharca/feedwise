import SwiftUI

/// The Feedwise mark: article lines narrowing to a single point, forming an F.
/// Fills a square; the same geometry as `scripts/generate-icons.mjs`.
struct BrandMark: Shape {
    func path(in rect: CGRect) -> Path {
        let side = min(rect.width, rect.height)
        let unit = side / 244
        let origin = CGPoint(x: rect.midX - side / 2, y: rect.midY - side / 2)
        func box(_ x: CGFloat, _ y: CGFloat, _ width: CGFloat, _ height: CGFloat) -> CGRect {
            CGRect(x: origin.x + x * unit, y: origin.y + y * unit, width: width * unit, height: height * unit)
        }
        let corner = CGSize(width: 30 * unit, height: 30 * unit)
        var path = Path()
        path.addRoundedRect(in: box(10, 0, 224, 60), cornerSize: corner)
        path.addRoundedRect(in: box(10, 90, 152, 60), cornerSize: corner)
        path.addEllipse(in: box(6, 176, 68, 68))
        return path
    }
}
