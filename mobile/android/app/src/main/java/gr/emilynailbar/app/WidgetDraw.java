package gr.emilynailbar.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.SizeF;
import android.view.View;
import android.widget.RemoteViews;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONObject;

/** Draws one card (see site/src/lib/widgets.ts) at the size the person chose: small, wide or large. */
final class WidgetDraw {
    // Width and height in dp. The phone shows the largest one that fits.
    private static final int[][] SIZES = { { 100, 90 }, { 230, 90 }, { 100, 190 }, { 230, 190 }, { 230, 260 }, { 230, 330 }, { 230, 420 } };

    static RemoteViews widget(Context context, String kind, Bundle options) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            Map<SizeF, RemoteViews> all = new LinkedHashMap<>();
            for (int[] s : SIZES) all.put(new SizeF(s[0], s[1]), draw(context, kind, s[0], s[1]));
            return new RemoteViews(all);
        }
        // Held upright, a widget is as wide as MIN_WIDTH and as tall as MAX_HEIGHT.
        int w = options == null ? 0 : options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH), h = options == null ? 0 : options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT);
        int[] best = SIZES[0];
        for (int[] s : SIZES) if (s[0] <= w && s[1] <= h && s[0] * s[1] > best[0] * best[1]) best = s;
        return draw(context, kind, best[0], best[1]);
    }

    static RemoteViews draw(Context context, String kind, int width, int height) {
        WidgetStore store = new WidgetStore(context);
        boolean client = kind.equals("client");
        long now = System.currentTimeMillis() / 1000;
        JSONObject data = client ? null : store.data(), card;
        if (client) {
            card = WidgetStore.parse(store.text("client"));
            if (card == null) return message(context, kind, R.string.widget_client, R.string.widget_book, "/book");
        } else if (!store.connected()) return message(context, kind, title(kind), R.string.widget_connect, "/admin");
        else {
            JSONObject cards = data == null ? null : data.optJSONObject("cards");
            card = cards == null ? null : cards.optJSONObject(kind);
            // Yesterday's numbers must never pass for today's.
            if (card == null || now >= data.optLong("until")) return message(context, kind, title(kind), R.string.widget_waiting, "/admin");
        }
        return card(context, kind, card, data, width, height, now);
    }

    private static RemoteViews card(Context context, String kind, JSONObject card, JSONObject data, int width, int height, long now) {
        boolean wide = width >= 200, tall = height >= 180;
        List<JSONObject> rows = new ArrayList<>();
        JSONArray all = card.optJSONArray("rows"), bars = card.optJSONArray("bars");
        for (int i = 0; all != null && i < all.length(); i++) {
            JSONObject row = all.optJSONObject(i);
            if (row != null && (!row.has("until") || row.optLong("until") > now)) rows.add(row);
        }
        String big = card.optString("big"), unit = card.optString("unit"), line = card.optString("line"), link = card.optString("link", "/");
        if (big.isEmpty()) { // the next appointment itself is the headline
            if (rows.isEmpty()) return message(context, kind, card.optString("title"), line, "/book");
            JSONObject first = rows.remove(0);
            big = first.optString("a");
            unit = first.optString("b");
            line = first.optString("c");
        } else if (!rows.isEmpty()) {
            JSONObject first = rows.get(0);
            line = first.optString("a") + "  " + first.optString("b");
        }
        boolean hero = !card.has("big");

        RemoteViews v = new RemoteViews(context.getPackageName(), !wide ? R.layout.widget_small : tall ? R.layout.widget_large : R.layout.widget_wide);
        v.setTextViewText(R.id.widget_title, card.optString("title"));
        v.setTextViewText(R.id.widget_big, big);
        v.setTextViewText(R.id.widget_unit, unit);
        String foot = card.optString("foot");
        boolean side = wide && !tall && (rows.isEmpty() || hero); // nothing for the right half: the line goes there
        if (!wide) v.setTextViewText(R.id.widget_line, line);
        else {
            v.setTextViewText(R.id.widget_line, line);
            v.setViewVisibility(R.id.widget_line, (tall ? hero || rows.isEmpty() : side) ? View.VISIBLE : View.GONE);
            v.setTextViewText(R.id.widget_foot, foot);
            v.setViewVisibility(R.id.widget_foot, foot.isEmpty() ? View.GONE : View.VISIBLE);
            boolean withBars = bars != null && bars.length() > 0;
            v.setViewVisibility(R.id.widget_bars, withBars ? View.VISIBLE : View.GONE);
            int room = tall ? (height - 28 - 58 - (withBars ? 84 : 0) - (foot.isEmpty() ? 0 : 20) - (hero ? 22 : 0)) / 25 : withBars ? 0 : hero ? 1 : 3;
            // Rows under bars only when all of them fit; otherwise the bars take the space.
            if (withBars && rows.size() > room) room = 0;
            if (withBars) bars(context, v, bars, !tall ? 36 : room > 0 ? 44 : Math.max(44, Math.min(150, height - 28 - 58 - 46 - (foot.isEmpty() ? 0 : 20))));
            v.removeAllViews(R.id.widget_rows);
            // A last line saying how many more there are takes the place of a row.
            int shown = rows.size() <= room ? rows.size() : Math.max(0, tall ? room - 1 : room);
            for (int i = 0; i < shown; i++) v.addView(R.id.widget_rows, row(context, rows.get(i).optString("a"), rows.get(i).optString("b"), tall ? rows.get(i).optString("c") : "")); // no room beside the headline
            if (tall && shown < rows.size() && room > 0) v.addView(R.id.widget_rows, row(context, "", context.getString(R.string.widget_more, rows.size() - shown), ""));
        }
        long made = data == null ? 0 : data.optLong("made");
        // Small and wide widgets say how old they are only when that matters.
        boolean old = made > 0 && now - made > 2 * 3600 + 1800;
        if (made > 0 && (old || (wide && tall))) {
            v.setTextViewText(R.id.widget_time, new SimpleDateFormat("HH:mm", Locale.ROOT).format(new Date(made * 1000)));
            v.setViewVisibility(R.id.widget_time, View.VISIBLE);
            if (wide && tall) v.setOnClickPendingIntent(R.id.widget_time, PendingIntent.getBroadcast(context, 1, new Intent(context, SalonWidget.Client.class).setAction(SalonWidget.REFRESH), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        } else v.setViewVisibility(R.id.widget_time, View.GONE);
        v.setOnClickPendingIntent(android.R.id.background, open(context, kind, link));
        return v;
    }

    private static RemoteViews row(Context context, String a, String b, String c) {
        RemoteViews r = new RemoteViews(context.getPackageName(), R.layout.widget_row);
        r.setTextViewText(R.id.widget_a, a);
        r.setViewVisibility(R.id.widget_a, a.isEmpty() ? View.GONE : View.VISIBLE);
        r.setTextViewText(R.id.widget_b, b);
        r.setTextViewText(R.id.widget_c, c);
        return r;
    }

    /** Seven small columns. The picture is white and the layout colours it, so it follows the dark look by itself. */
    private static void bars(Context context, RemoteViews v, JSONArray bars, int heightDp) {
        float dp = context.getResources().getDisplayMetrics().density;
        int w = Math.round(14 * dp), h = Math.round(heightDp * dp), most = 1;
        for (int i = 0; i < bars.length(); i++) most = Math.max(most, bars.optJSONObject(i).optInt("n"));
        v.removeAllViews(R.id.widget_bars);
        for (int i = 0; i < bars.length(); i++) {
            JSONObject bar = bars.optJSONObject(i);
            int n = bar.optInt("n");
            Bitmap picture = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
            Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
            paint.setARGB(bar.optBoolean("on") ? 255 : bar.optBoolean("off") ? 40 : 110, 255, 255, 255);
            float size = Math.max(3 * dp, (h * (float) n) / most);
            new Canvas(picture).drawRoundRect(0, h - size, w, h, Math.min(4 * dp, size / 2), Math.min(4 * dp, size / 2), paint);
            RemoteViews b = new RemoteViews(context.getPackageName(), R.layout.widget_bar);
            b.setImageViewBitmap(R.id.widget_bar, picture);
            b.setTextViewText(R.id.widget_bar_n, bar.optBoolean("off") ? "–" : String.valueOf(n));
            b.setTextViewText(R.id.widget_bar_l, bar.optString("l"));
            v.addView(R.id.widget_bars, b);
        }
    }

    private static int title(String kind) {
        switch (kind) {
            case "attention": return R.string.widget_attention;
            case "week": return R.string.widget_week;
            case "team": return R.string.widget_team;
            case "visits": return R.string.widget_visits;
            default: return R.string.widget_today;
        }
    }

    private static RemoteViews message(Context context, String kind, int title, int text, String link) {
        return message(context, kind, context.getString(title), context.getString(text), link);
    }

    private static RemoteViews message(Context context, String kind, String title, String text, String link) {
        RemoteViews v = new RemoteViews(context.getPackageName(), R.layout.widget_message);
        v.setTextViewText(R.id.widget_title, title);
        v.setTextViewText(R.id.widget_line, text);
        v.setOnClickPendingIntent(android.R.id.background, open(context, kind, link));
        return v;
    }

    private static PendingIntent open(Context context, String kind, String link) {
        // The address makes each link its own PendingIntent; nothing else reads it.
        Intent intent = new Intent(context, MainActivity.class).setAction(MainActivity.OPEN).setData(Uri.parse("emily-widget:" + kind + link)).putExtra("path", link)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
}
