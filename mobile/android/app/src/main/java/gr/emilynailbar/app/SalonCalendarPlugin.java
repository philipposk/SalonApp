package gr.emilynailbar.app;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.provider.CalendarContract;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Opens the phone's calendar app with the appointment filled in. Needs no permission. */
@CapacitorPlugin(name = "SalonCalendar")
public class SalonCalendarPlugin extends Plugin {
    @PluginMethod
    public void add(PluginCall call) {
        String title = call.getString("title");
        // Whole numbers from the page can arrive as any number type.
        double start = call.getData().optDouble("start"), end = call.getData().optDouble("end");
        if (title == null || !(end > start)) {
            call.reject("Bad event");
            return;
        }
        Intent intent = new Intent(Intent.ACTION_INSERT)
            .setData(CalendarContract.Events.CONTENT_URI)
            .putExtra(CalendarContract.Events.TITLE, title)
            .putExtra(CalendarContract.Events.EVENT_LOCATION, call.getString("location", ""))
            .putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, (long) start)
            .putExtra(CalendarContract.EXTRA_EVENT_END_TIME, (long) end);
        try {
            getActivity().startActivity(intent);
            call.resolve();
        } catch (ActivityNotFoundException e) {
            call.reject("No calendar app");
        }
    }
}
