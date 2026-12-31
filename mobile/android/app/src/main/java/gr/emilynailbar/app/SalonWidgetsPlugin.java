package gr.emilynailbar.app;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Lets the website connect the home screen widgets and give them the client's appointments. */
@CapacitorPlugin(name = "SalonWidgets")
public class SalonWidgetsPlugin extends Plugin {
    @PluginMethod
    public void info(PluginCall call) {
        call.resolve(new JSObject().put("id", new WidgetStore(getContext()).text("id")).put("canAdd", canAdd()).put("admin", BuildConfig.ADMIN_WIDGETS));
    }

    @PluginMethod
    public void connect(PluginCall call) {
        if (!BuildConfig.ADMIN_WIDGETS) {
            call.reject("Not in this version");
            return;
        }
        String id = call.getString("id", ""), key = call.getString("key", ""), url = call.getString("url", "");
        // The key only ever goes to the site this app shows.
        String site = getBridge().getServerUrl();
        if (id.isEmpty() || key.isEmpty() || site == null || !url.startsWith(site.replaceAll("/+$", "") + "/")) {
            call.reject("Bad address");
            return;
        }
        new WidgetStore(getContext()).connect(id, key, url, call.getString("agent", ""));
        SalonWidget.showAdmin(getContext());
        refreshNow();
        call.resolve();
    }

    @PluginMethod
    public void disconnect(PluginCall call) {
        WidgetJob.stop(getContext());
        new WidgetStore(getContext()).disconnect();
        SalonWidget.drawAll(getContext());
        call.resolve();
    }

    @PluginMethod
    public void refresh(PluginCall call) {
        refreshNow();
        call.resolve();
    }

    private void refreshNow() {
        WidgetJob.ask(getContext(), true);
        SalonWidget.drawAll(getContext());
    }

    /** The client's card, or an empty text on a phone that must not show one. */
    @PluginMethod
    public void client(PluginCall call) {
        new WidgetStore(getContext()).prefs.edit().putString("client", call.getString("card", "")).apply();
        SalonWidget.drawAll(getContext());
        call.resolve();
    }

    private boolean canAdd() {
        AppWidgetManager manager = AppWidgetManager.getInstance(getContext());
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && manager != null && manager.isRequestPinAppWidgetSupported();
    }

    /** The phone's own "Add to home screen" question for one widget. */
    @PluginMethod
    public void add(PluginCall call) {
        for (Class<?> kind : SalonWidget.KINDS) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && canAdd() && SalonWidget.name(kind).equals(call.getString("kind"))
                && AppWidgetManager.getInstance(getContext()).requestPinAppWidget(new ComponentName(getContext(), kind), null, null)) {
                call.resolve();
                return;
            }
        }
        call.reject("Not possible");
    }
}
