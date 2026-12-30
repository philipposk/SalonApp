import Foundation

/// One widget's content, as the website writes it (site/src/lib/widgets.ts). The phone only draws it.
struct Card: Codable, Equatable {
    struct Row: Codable, Equatable { var a: String; var b: String; var c: String?; var until: Double? }
    struct Bar: Codable, Equatable { var l: String; var n: Int; var on: Bool?; var off: Bool? }
    var title: String
    var big: String?
    var unit: String?
    var line: String?
    var rows: [Row]
    var bars: [Bar]?
    var foot: String?
    var link: String
}

struct Answer: Codable, Equatable {
    var v: Int
    var made: Double
    var until: Double
    var refresh: Double
    var cards: [String: Card]
}

/// What a widget shows at one moment.
struct Shown: Equatable {
    var title: String
    var big = ""
    var unit = ""
    var line = ""
    var rows: [Card.Row] = []
    var bars: [Card.Bar] = []
    var foot = ""
    var link = "/"
    /// When the numbers are from; empty on the client's own widget.
    var made: Date?
    /// Only a sentence, no numbers.
    var message = false

    static func text(_ title: String, _ line: String, link: String) -> Shown {
        Shown(title: title, line: line, link: link, message: true)
    }

    /// Rows whose time has passed are gone, also without internet.
    init(card: Card, made: Date?, at now: Date) {
        var rows = card.rows.filter { $0.until.map { $0 > now.timeIntervalSince1970 } ?? true }
        title = card.title
        self.made = made
        link = card.link
        foot = card.foot ?? ""
        bars = card.bars ?? []
        if let big = card.big {
            self.big = big
            unit = card.unit ?? ""
            line = rows.first.map { "\($0.a)  \($0.b)" } ?? card.line ?? ""
        } else if let first = rows.first { // the next appointment itself is the headline
            rows.removeFirst()
            big = first.a
            unit = first.b
            line = first.c ?? ""
        } else {
            line = card.line ?? ""
            link = "/book"
            message = true
        }
        self.rows = rows
        hero = card.big == nil && !message
    }
    /// The headline is an appointment, so its line belongs to it and not to the rows.
    var hero = false

    init(title: String, line: String, link: String, message: Bool) {
        self.title = title
        self.line = line
        self.link = link
        self.message = message
    }
}
