package gr.emilynailbar.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Bundle;
import org.json.JSONArray;
import org.json.JSONObject;

/** The home screen widgets. Each kind is one entry in the phone's widget list; WidgetDraw draws them all the same way. */
public abstract class SalonWidget extends AppWidgetProvider {
    static final String REFRESH = "gr.emilynailbar.app.WIDGET_REFRESH", TICK = "gr.emilynailbar.app.WIDGET_TICK";

    public static class Today extends SalonWidget {}
    public static class Attention extends SalonWidget {}
    public static class Week extends SalonWidget {}
    public static class Team extends SalonWidget {}
    public static class Visits extends SalonWidget {}
    /** The client's next appointment. It needs no key and no internet. */
    public static class Client extends SalonWidget {}

    static final Class<?>[] KINDS = { Today.class, Attention.class, Week.class, Team.class, Visits.class, Client.class };

    /** The five for admins are not in the phone's widget list until an admin connects this phone, so clients never see them. */
    static void showAdmin(Context context) {
        for (Class<?> kind : KINDS) {
            if (kind != Client.class) context.getPackageManager().setComponentEnabledSetting(new ComponentName(context, kind), PackageManager.COMPONENT_ENABLED_STATE_ENABLED, PackageManager.DONT_KILL_APP);
        }
    }

    static String name(Class<?> kind) {
        return kind.getSimpleName().toLowerCase(java.util.Locale.ROOT);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        if (REFRESH.equals(intent.getAction())) WidgetJob.ask(context, true);
        else if (TICK.equals(intent.getAction())) {
            WidgetJob.ask(context, false);
            drawAll(context);
        } else super.onReceive(context, intent);
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) manager.updateAppWidget(id, WidgetDraw.widget(context, name(getClass()), manager.getAppWidgetOptions(id)));
        if (!(this instanceof Client)) WidgetJob.ask(context, false);
        nextTick(context);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle options) {
        manager.updateAppWidget(id, WidgetDraw.widget(context, name(getClass()), options));
    }

    static void drawAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        if (manager == null) return; // a device without a home screen
        for (Class<?> kind : KINDS) {
            for (int id : manager.getAppWidgetIds(new ComponentName(context, kind)))
                manager.updateAppWidget(id, WidgetDraw.widget(context, name(kind), manager.getAppWidgetOptions(id)));
        }
        nextTick(context);
    }

    /** Draws again when the next appointment starts or the day ends. It never wakes a sleeping phone. */
    private static void nextTick(Context context) {
        WidgetStore store = new WidgetStore(context);
        long now = System.currentTimeMillis() / 1000, next = Long.MAX_VALUE;
        JSONObject data = store.data(), cards = data == null ? null : data.optJSONObject("cards");
        if (data != null && data.optLong("until") > now) next = data.optLong("until");
        JSONObject[] timed = { cards == null ? null : cards.optJSONObject("today"), WidgetStore.parse(store.text("client")) };
        for (JSONObject card : timed) {
            JSONArray rows = card == null ? null : card.optJSONArray("rows");
            for (int i = 0; rows != null && i < rows.length(); i++) {
                long until = rows.optJSONObject(i) == null ? 0 : rows.optJSONObject(i).optLong("until");
                if (until > now) next = Math.min(next, until);
            }
        }
        AlarmManager alarms = context.getSystemService(AlarmManager.class);
        PendingIntent tick = PendingIntent.getBroadcast(context, 0, new Intent(context, Client.class).setAction(TICK), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        if (next == Long.MAX_VALUE) alarms.cancel(tick);
        else alarms.set(AlarmManager.RTC, (next + 1) * 1000, tick);
    }
}
