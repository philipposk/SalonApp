import Capacitor
import WidgetKit

/// Lets the website connect the home screen widgets and give them the client's appointments.
@objc(SalonWidgetsPlugin)
public class SalonWidgetsPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "SalonWidgetsPlugin"
    public let jsName = "SalonWidgets"
    public let pluginMethods: [CAPPluginMethod] = ["info", "connect", "disconnect", "refresh", "client"].map {
        CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise)
    }
    private let store = WidgetStore()

    @objc func info(_ call: CAPPluginCall) {
        // Older iPhones have no widgets of this kind, so the website offers none.
        guard #available(iOS 17.0, *) else { return call.unavailable("Needs iOS 17") }
        #if ADMIN_WIDGETS
        let admin = true
        #else
        let admin = false // the website then shows no "Widgets" button on /admin
        #endif
        call.resolve(["id": store.text("id"), "canAdd": false, "admin": admin])
    }

    @objc func connect(_ call: CAPPluginCall) {
        // The key only ever goes to the site this app shows.
        guard let id = call.getString("id"), let key = call.getString("key"), !key.isEmpty, let url = call.getString("url").flatMap(URL.init(string:)),
              let site = bridge?.config.serverURL, url.scheme == site.scheme, url.host == site.host, url.port == site.port else { return call.reject("Bad address") }
        store.connect(id: id, key: key, url: url.absoluteString, agent: call.getString("agent") ?? "")
        guard store.connected else { return call.reject("Not saved") }
        Self.redraw()
        call.resolve()
    }

    @objc func disconnect(_ call: CAPPluginCall) {
        store.forget()
        Self.redraw()
        call.resolve()
    }

    @objc func refresh(_ call: CAPPluginCall) {
        Self.refresh()
        call.resolve()
    }

    /// The client's card, or an empty text on a phone that must not show one.
    @objc func client(_ call: CAPPluginCall) {
        let card = call.getString("card") ?? ""
        // The website sends it on every page; iPhones count how often widgets are redrawn.
        if card != store.text("client") {
            store.set("client", card)
            WidgetCenter.shared.reloadTimelines(ofKind: "client")
        }
        call.resolve()
    }

    static func refresh() {
        let store = WidgetStore()
        guard store.connected else { return }
        store.askAgain()
        redraw()
    }
    private static func redraw() { WidgetCenter.shared.reloadAllTimelines() }
}
