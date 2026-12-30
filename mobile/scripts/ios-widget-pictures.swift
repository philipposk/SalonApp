import AppKit
import SwiftUI

struct Samples: Codable { var now: Double; var admin: Answer; var quiet: Answer; var client: Card }

@main
struct Pictures {
    @MainActor static func main() throws {
        let samples = try JSONDecoder().decode(Samples.self, from: Data(contentsOf: URL(fileURLWithPath: CommandLine.arguments[1])))
        let folder = URL(fileURLWithPath: CommandLine.arguments[2]), now = Date(timeIntervalSince1970: samples.now)
        // Points on an iPhone 17; the system adds 16 of space around the content.
        let sizes: [(String, WidgetSize, CGFloat, CGFloat)] = [("small", .small, 170, 170), ("wide", .wide, 364, 170), ("large", .large, 364, 382)]
        for (set, answer) in [("admin", samples.admin), ("quiet", samples.quiet)] {
            var cards = answer.cards
            cards["client"] = samples.client
            for (kind, card) in cards {
                for (name, size, w, h) in sizes {
                    for dark in [false, true] where !dark || set == "admin" {
                        let shown = Shown(card: card, made: kind == "client" ? nil : now, at: now)
                        let view = CardView(shown: shown, size: size, more: "και άλλα %d", now: now).padding(16).frame(width: w, height: h)
                            .background(Color.salon(.paper, dark: dark)).clipShape(RoundedRectangle(cornerRadius: 26)).environment(\.colorScheme, dark ? .dark : .light)
                        let renderer = ImageRenderer(content: view)
                        renderer.scale = 3
                        guard let image = renderer.cgImage, let png = NSBitmapImageRep(cgImage: image).representation(using: .png, properties: [:]) else { fatalError("no picture of \(kind)") }
                        try png.write(to: folder.appendingPathComponent("\(dark ? "dark" : set)-\(kind)-\(name).png"))
                    }
                }
            }
        }
        // Rows leave at their time; without any, the client's widget invites to book.
        let later = Shown(card: samples.client, made: nil, at: Date(timeIntervalSince1970: samples.client.rows[0].until! + 1))
        precondition(later.hero && later.rows.isEmpty && later.unit.contains("28"))
        let never = Shown(card: samples.client, made: nil, at: .distantFuture)
        precondition(never.message && never.link == "/book" && never.line == "Κλείσε ραντεβού")
        precondition(Shown(card: samples.admin.cards["today"]!, made: now, at: .distantFuture).rows.isEmpty)
    }
}
