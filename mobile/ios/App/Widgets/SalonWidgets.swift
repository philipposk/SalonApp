import SwiftUI
import WidgetKit

/// The kinds of widget. The first five are for the salon's admins, the last is the client's own appointment.
enum Kind: String {
    case today, attention, week, team, visits, client
    var title: LocalizedStringResource {
        switch self {
        case .today: return "widget_today"
        case .attention: return "widget_attention"
        case .week: return "widget_week"
        case .team: return "widget_team"
        case .visits: return "widget_visits"
        case .client: return "widget_client"
        }
    }
}

struct Entry: TimelineEntry {
    let date: Date
    let shown: Shown
}

struct Provider: TimelineProvider {
    let kind: Kind

    func placeholder(in context: Context) -> Entry { Entry(date: Date(), shown: .example(kind)) }

    func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) {
        let now = Date(), store = WidgetStore()
        // In the list of widgets an example says more than "not connected".
        if context.isPreview && (kind == .client ? store.client == nil : store.answer == nil) { return completion(Entry(date: now, shown: .example(kind))) }
        completion(Entry(date: now, shown: shown(store.answer, store.client, connected: store.connected, at: now)))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
        Task {
            let store = WidgetStore(), now = Date()
            var answer: Answer?
            if kind != .client { answer = await store.latest(now: now) }
            let client = store.client, connected = store.connected
            // One picture now, and one more each time a row's hour passes or the day ends.
            let card = kind == .client ? client : answer?.cards[kind.rawValue]
            var times = (card?.rows ?? []).compactMap(\.until)
            if let answer { times.append(answer.until) }
            let later = Set(times).filter { $0 > now.timeIntervalSince1970 }.sorted().prefix(20).map { Date(timeIntervalSince1970: $0 + 1) }
            let known = answer // the closure below needs a value that stays the same
            let entries = ([now] + later).map { Entry(date: $0, shown: shown(known, client, connected: connected, at: $0)) }
            let wait: Double = kind == .client ? 24 * 3600 : !connected ? 12 * 3600 : answer.map { max(900, min($0.refresh, $0.until - now.timeIntervalSince1970 + 60)) } ?? 900
            completion(Timeline(entries: entries, policy: .after(now.addingTimeInterval(wait))))
        }
    }

    private func shown(_ answer: Answer?, _ client: Card?, connected: Bool, at now: Date) -> Shown {
        let title = String(localized: kind.title)
        if kind == .client {
            return client.map { Shown(card: $0, made: nil, at: now) } ?? .text(title, String(localized: "widget_book"), link: "/book")
        }
        guard connected else { return .text(title, String(localized: "widget_connect"), link: "/admin") }
        // Yesterday's numbers must never pass for today's.
        guard let answer, now.timeIntervalSince1970 < answer.until, let card = answer.cards[kind.rawValue] else { return .text(title, String(localized: "widget_waiting"), link: "/admin") }
        return Shown(card: card, made: Date(timeIntervalSince1970: answer.made), at: now)
    }
}

extension Shown {
    /// What the list of widgets shows before anything is connected.
    static func example(_ kind: Kind) -> Shown {
        let title = String(localized: kind.title), now = Date()
        func card(_ big: String?, _ unit: String?, _ rows: [(String, String)], bars: [Int] = []) -> Shown {
            Shown(card: Card(title: title, big: big, unit: unit, line: nil, rows: rows.map { .init(a: $0.0, b: $0.1, c: nil, until: nil) },
                             bars: bars.isEmpty ? nil : bars.enumerated().map { .init(l: "·", n: $0.element, on: $0.offset == 0, off: false) }, foot: nil, link: "/"), made: nil, at: now)
        }
        let bookings = String(localized: "widget_bookings")
        switch kind {
        case .today: return card("12", bookings, [("11:30", "Emily"), ("12:15", "Emily"), ("14:00", "Emily")])
        case .attention: return card("2", String(localized: "widget_things"), [("2", "WhatsApp")])
        case .week: return card("58", bookings, [], bars: [12, 9, 14, 11, 12, 0, 8])
        case .team: return card("5", String(localized: "widget_at_work"), [("Emily", "11:30")])
        case .visits: return card("42", String(localized: "widget_visitors"), [], bars: [30, 42, 25, 38, 51, 20, 42])
        case .client: return card(nil, nil, [("17:30", now.formatted(.dateTime.weekday(.wide).day().month(.wide)))])
        }
    }
}

struct EntryView: View {
    let entry: Entry
    @Environment(\.widgetFamily) private var family
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        content
            .widgetURL(URL(string: "emily-widget://open\(entry.shown.link)"))
            // Hidden on a locked iPhone when the person hides sensitive content there.
            .privacySensitive()
            .containerBackground(for: .widget) { Color.salon(.paper, dark: scheme == .dark) }
    }

    @ViewBuilder private var content: some View {
        switch family {
        case .accessoryInline: Text(entry.shown.message ? entry.shown.line : "\(entry.shown.big) \(entry.shown.unit)")
        case .accessoryCircular:
            VStack(spacing: 0) {
                Text(entry.shown.big.isEmpty ? "E" : entry.shown.big).font(.system(size: 22, weight: .semibold, design: .serif)).minimumScaleFactor(0.5)
                if !entry.shown.unit.isEmpty { Text(entry.shown.unit).font(.system(size: 9)).minimumScaleFactor(0.6) }
            }.lineLimit(1).padding(4)
        case .accessoryRectangular:
            VStack(alignment: .leading) {
                Text(entry.shown.title).font(.headline).widgetAccentable()
                if !entry.shown.message { Text("\(entry.shown.big) \(entry.shown.unit)") }
                Text(entry.shown.line).foregroundStyle(.secondary)
            }.lineLimit(1).frame(maxWidth: .infinity, alignment: .leading)
        default:
            CardView(shown: entry.shown, size: family == .systemSmall ? .small : family == .systemMedium ? .wide : .large, more: String(localized: "widget_more"), now: entry.date)
        }
    }
}

private func salonWidget(_ kind: Kind, _ about: LocalizedStringResource, lockScreen: Bool = false) -> some WidgetConfiguration {
    StaticConfiguration(kind: kind.rawValue, provider: Provider(kind: kind)) { EntryView(entry: $0) }
        .configurationDisplayName(Text(kind.title))
        .description(Text(about))
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge] + (lockScreen ? [.accessoryInline, .accessoryCircular, .accessoryRectangular] : []))
}

struct TodayWidget: Widget { var body: some WidgetConfiguration { salonWidget(.today, "widget_today_about", lockScreen: true) } }
struct AttentionWidget: Widget { var body: some WidgetConfiguration { salonWidget(.attention, "widget_attention_about", lockScreen: true) } }
struct WeekWidget: Widget { var body: some WidgetConfiguration { salonWidget(.week, "widget_week_about") } }
struct TeamWidget: Widget { var body: some WidgetConfiguration { salonWidget(.team, "widget_team_about") } }
struct VisitsWidget: Widget { var body: some WidgetConfiguration { salonWidget(.visits, "widget_visits_about") } }
struct ClientWidget: Widget { var body: some WidgetConfiguration { salonWidget(.client, "widget_client_about", lockScreen: true) } }

@main
struct SalonWidgetBundle: WidgetBundle {
    // The five for admins need a staff sign-in, which Apple's reviewer has no way to try, so a store build leaves
    // them out until there is one with sample data. EMILY_FLAGS=ADMIN_WIDGETS builds them in (TestFlight).
    var body: some Widget {
        ClientWidget()
        #if ADMIN_WIDGETS
        TodayWidget()
        AttentionWidget()
        WeekWidget()
        TeamWidget()
        VisitsWidget()
        #endif
    }
}
