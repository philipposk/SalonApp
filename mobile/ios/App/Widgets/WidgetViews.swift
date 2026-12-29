import SwiftUI

enum WidgetSize { case small, wide, large }

extension Color {
    /// The salon's colours, light and dark.
    static func salon(_ name: SalonColor, dark: Bool) -> Color {
        let rgb = dark ? name.dark : name.light
        return Color(red: Double(rgb >> 16 & 255) / 255, green: Double(rgb >> 8 & 255) / 255, blue: Double(rgb & 255) / 255)
    }
}
enum SalonColor {
    case paper, ink, muted, accent
    var light: Int { switch self { case .paper: return 0xFFFBF8; case .ink: return 0x2E1A1D; case .muted: return 0x75595D; case .accent: return 0x60171D } }
    var dark: Int { switch self { case .paper: return 0x211215; case .ink: return 0xF7ECE8; case .muted: return 0xC2A9AB; case .accent: return 0xEDB0B4 } }
}

/// Draws one card at the size the person chose.
struct CardView: View {
    let shown: Shown
    let size: WidgetSize
    var more = "+%d"
    var now = Date()
    @Environment(\.colorScheme) private var scheme
    private func color(_ c: SalonColor) -> Color { .salon(c, dark: scheme == .dark) }

    var body: some View {
        Group {
            if shown.message { message } else {
                switch size {
                case .small: small
                case .wide: wide
                case .large: large
                }
            }
        }
        .foregroundStyle(color(.ink))
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }

    private var title: some View { Text(shown.title).font(.system(size: 13, weight: .semibold)).foregroundStyle(color(.accent)).lineLimit(1).minimumScaleFactor(0.8) }
    private var big: some View { Text(shown.big).font(.system(size: 40, weight: .regular, design: .serif)).lineLimit(1).minimumScaleFactor(0.6) }
    private func muted(_ s: String, lines: Int = 1) -> some View { Text(s).font(.system(size: 12)).foregroundStyle(color(.muted)).lineLimit(lines) }
    @ViewBuilder private func time(always: Bool) -> some View {
        // Smaller widgets say how old they are only when that matters.
        if let made = shown.made, always || now.timeIntervalSince(made) > 9000 { Text(made, style: .time).font(.system(size: 11)).foregroundStyle(color(.muted)) }
    }

    private var message: some View {
        VStack(alignment: .leading, spacing: 6) {
            title
            Text(shown.line).font(.system(size: 14)).lineLimit(5).minimumScaleFactor(0.8)
        }
    }

    private var small: some View {
        VStack(alignment: .leading, spacing: 1) {
            HStack { title; Spacer(minLength: 4); time(always: false) }
            Spacer(minLength: 2)
            big
            Text(shown.unit).font(.system(size: 14)).lineLimit(1).minimumScaleFactor(0.75)
            Spacer(minLength: 2)
            muted(shown.line, lines: 2)
        }
    }

    private var wide: some View {
        HStack(alignment: .center, spacing: 14) {
            VStack(alignment: .leading, spacing: 1) {
                HStack(spacing: 6) { title; time(always: false) }
                big
                Text(shown.unit).font(.system(size: 14)).lineLimit(1).minimumScaleFactor(0.75)
                if !shown.foot.isEmpty { muted(shown.foot) }
            }
            .frame(width: shown.hero ? 150 : 104, alignment: .leading)
            VStack(alignment: .leading, spacing: 7) {
                if !shown.bars.isEmpty { bars(height: 62) } else {
                    if shown.hero || shown.rows.isEmpty { Text(shown.line).font(.system(size: 14)).lineLimit(3) }
                    ForEach(Array(shown.rows.prefix(shown.hero ? 1 : 4).enumerated()), id: \.offset) { row($0.element) }
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .frame(maxHeight: .infinity)
    }

    private var large: some View {
        let room = shown.bars.isEmpty ? (shown.hero ? 8 : 9) : 6
        // Rows under bars only when all of them fit; otherwise the bars take the space.
        let list = shown.rows.count <= room ? shown.rows : shown.bars.isEmpty ? Array(shown.rows.prefix(room - 1)) : []
        return VStack(alignment: .leading, spacing: 8) {
            HStack { title; Spacer(minLength: 4); time(always: true) }
            HStack(alignment: .firstTextBaseline, spacing: 8) { big; Text(shown.unit).font(.system(size: 16)).lineLimit(1).minimumScaleFactor(0.75) }
            if shown.hero || shown.rows.isEmpty { Text(shown.line).font(.system(size: 14)).foregroundStyle(color(.muted)).lineLimit(2) }
            if !shown.bars.isEmpty { bars(height: list.isEmpty ? 170 : 56) }
            ForEach(Array(list.enumerated()), id: \.offset) { row($0.element) }
            if list.count < shown.rows.count && shown.bars.isEmpty { muted(String(format: more, shown.rows.count - list.count)) }
            Spacer(minLength: 0)
            if !shown.foot.isEmpty { Text(shown.foot).font(.system(size: 14, weight: .medium)).lineLimit(1) }
        }
    }

    private func row(_ r: Card.Row) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 7) {
            Text(r.a).font(.system(size: 14, weight: .semibold)).monospacedDigit().foregroundStyle(color(.accent)).layoutPriority(2)
            Text(r.b).font(.system(size: 14)).layoutPriority(1)
            if let c = r.c, size == .large { Text(c).font(.system(size: 13)).foregroundStyle(color(.muted)) }
        }
        .lineLimit(1)
        .accessibilityElement(children: .combine)
    }

    private func bars(height: CGFloat) -> some View {
        let most = max(1, shown.bars.map(\.n).max() ?? 1)
        return HStack(alignment: .bottom, spacing: 4) {
            ForEach(Array(shown.bars.enumerated()), id: \.offset) { _, bar in
                VStack(spacing: 2) {
                    Text(bar.off == true ? "–" : "\(bar.n)").font(.system(size: 11)).monospacedDigit()
                    RoundedRectangle(cornerRadius: 4).fill(color(.accent)).opacity(bar.on == true ? 1 : bar.off == true ? 0.15 : 0.42)
                        .frame(width: 16, height: max(3, height * CGFloat(bar.n) / CGFloat(most)))
                    Text(bar.l).font(.system(size: 10)).foregroundStyle(color(.muted)).fixedSize()
                }
                .frame(maxWidth: .infinity)
                .accessibilityElement(children: .combine)
            }
        }
    }
}
