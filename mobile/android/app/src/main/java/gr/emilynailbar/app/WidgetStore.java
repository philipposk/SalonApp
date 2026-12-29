package gr.emilynailbar.app;

import android.content.Context;
import android.content.SharedPreferences;
import org.json.JSONException;
import org.json.JSONObject;

/** What the widgets remember on the phone: the key an admin gave this device, the last answer, and the client's own card. */
final class WidgetStore {
    final SharedPreferences prefs;

    WidgetStore(Context context) {
        prefs = context.getApplicationContext().getSharedPreferences("salon_widgets", Context.MODE_PRIVATE);
    }

    String text(String name) {
        return prefs.getString(name, "");
    }

    boolean connected() {
        return !text("key").isEmpty();
    }

    void connect(String id, String key, String url, String agent) {
        prefs.edit().putString("id", id).putString("key", key).putString("url", url).putString("agent", agent).remove("data").apply();
    }

    void disconnect() {
        prefs.edit().remove("id").remove("key").remove("url").remove("agent").remove("data").apply();
    }

    /** The last answer of the website, or null. */
    JSONObject data() {
        return parse(text("data"));
    }

    static JSONObject parse(String json) {
        if (json == null || json.isEmpty()) return null;
        try {
            return new JSONObject(json);
        } catch (JSONException e) {
            return null;
        }
    }
}
