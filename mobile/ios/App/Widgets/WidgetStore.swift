import Foundation

/// What the app and its widgets share on this iPhone: the key an admin gave it, the last answer, and the client's own card.
struct WidgetStore {
    static let group = "group.gr.emilynailbar.app"
    private let box = UserDefaults(suiteName: WidgetStore.group)

    func text(_ name: String) -> String { box?.string(forKey: name) ?? "" }
    func set(_ name: String, _ value: String) { box?.set(value, forKey: name) }
    var connected: Bool { !text("key").isEmpty }

    func connect(id: String, key: String, url: String, agent: String) {
        forget()
        for (name, value) in ["id": id, "url": url, "agent": agent, "key": key] { set(name, value) }
    }
    func forget() { for name in ["key", "id", "url", "agent", "data", "ask"] { box?.removeObject(forKey: name) } }

    var answer: Answer? { decode("data") }
    var client: Card? { decode("client") }
    private func decode<T: Decodable>(_ name: String) -> T? { text(name).data(using: .utf8).flatMap { try? JSONDecoder().decode(T.self, from: $0) } }

    /// The app asks for new numbers: the next widget to draw must not use the kept ones.
    func askAgain() { box?.set(true, forKey: "ask") }

    /// The latest numbers: kept ones while they are fresh, else from the website. Old ones when there is no internet.
    func latest(now: Date = Date()) async -> Answer? {
        let kept = answer, time = now.timeIntervalSince1970
        // All widgets ask within the same minute; one answer serves them.
        if let kept, !(box?.bool(forKey: "ask") ?? false), time < kept.until, time >= kept.made - 300, time < kept.made + 300 { return kept }
        let key = text("key")
        guard connected, let url = URL(string: text("url")) else { return nil }
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 15)
        request.setValue("Bearer \(key)", forHTTPHeaderField: "Authorization")
        request.setValue(text("agent"), forHTTPHeaderField: "User-Agent")
        guard let (data, response) = try? await URLSession.shared.data(for: request), let code = (response as? HTTPURLResponse)?.statusCode else { return kept }
        // Signed out or connected anew while waiting: this answer belongs to the old key.
        guard key == text("key") else { return answer }
        if code == 401 { forget(); return nil }
        guard code == 200, let fresh = try? JSONDecoder().decode(Answer.self, from: data), fresh.v == 1 else { return kept }
        set("data", String(decoding: data, as: UTF8.self))
        box?.removeObject(forKey: "ask")
        return fresh
    }
}
