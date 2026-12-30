import Capacitor
import EventKit
import EventKitUI

/// Opens the iPhone's own "New event" sheet with the appointment filled in.
/// The app never reads the calendar; the person presses Add, or closes the sheet.
@objc(SalonCalendarPlugin)
public class SalonCalendarPlugin: CAPPlugin, CAPBridgedPlugin, EKEventEditViewDelegate {
    public let identifier = "SalonCalendarPlugin"
    public let jsName = "SalonCalendar"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "add", returnType: CAPPluginReturnPromise)
    ]
    private let store = EKEventStore()

    @objc func add(_ call: CAPPluginCall) {
        guard let title = call.getString("title"), let start = call.getDouble("start"), let end = call.getDouble("end"), end > start else {
            call.reject("Bad event")
            return
        }
        let place = call.getString("location")
        let open = { [weak self] in
            guard let self = self, let host = self.bridge?.viewController else { return call.reject("No screen") }
            let event = EKEvent(eventStore: self.store)
            event.title = title
            event.startDate = Date(timeIntervalSince1970: start / 1000)
            event.endDate = Date(timeIntervalSince1970: end / 1000)
            event.location = place
            let sheet = EKEventEditViewController()
            sheet.eventStore = self.store
            sheet.event = event
            sheet.editViewDelegate = self
            host.present(sheet, animated: true)
            call.resolve()
        }
        if #available(iOS 17.0, *) {
            DispatchQueue.main.async(execute: open)
        } else {
            // Older iPhones ask for permission before showing the sheet.
            store.requestAccess(to: .event) { granted, _ in
                DispatchQueue.main.async { granted ? open() : call.reject("Not allowed") }
            }
        }
    }

    public func eventEditViewController(_ controller: EKEventEditViewController, didCompleteWith action: EKEventEditViewAction) {
        controller.dismiss(animated: true)
    }
}

/// The app's only screen: the salon, plus the calendar feature above and the widgets.
class SalonViewController: CAPBridgeViewController {
    private var waiting: URL?

    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(SalonCalendarPlugin())
        bridge?.registerPluginInstance(SalonWidgetsPlugin())
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        if let url = waiting { open(widget: url) }
    }

    /// A tapped widget opens its page. Only pages of the site itself are accepted.
    func open(widget url: URL) {
        guard url.scheme == "emily-widget", let site = bridge?.config.serverURL, isViewLoaded else {
            waiting = url
            return
        }
        waiting = nil
        let path = url.path + (url.fragment.map { "#\($0)" } ?? "")
        guard path.range(of: "^/([a-z][a-z/-]*)?(#[a-z]+)?$", options: .regularExpression) != nil,
              let page = URL(string: path, relativeTo: site) else { return }
        webView?.load(URLRequest(url: page))
    }
}
