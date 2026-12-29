package gr.emilynailbar.app;

import static org.junit.Assert.*;

import android.app.Application;
import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;
import android.widget.TextView;
import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import org.json.JSONObject;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;

/** Draws every widget at every size, checks what is on it, and saves the pictures in mobile/build/widgets. */
@RunWith(RobolectricTestRunner.class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = 35, application = Application.class, qualifiers = "el-w411dp-h914dp-xxhdpi")
public class WidgetTest {
    private static final String[] KINDS = { "today", "attention", "week", "team", "visits", "client" };
    private static final int[][] SIZES = { { 100, 90 }, { 230, 90 }, { 100, 190 }, { 230, 190 }, { 230, 260 }, { 230, 330 }, { 230, 420 } };
    private Context context;
    private WidgetStore store;
    private JSONObject samples;

    @Before
    public void start() throws Exception {
        context = RuntimeEnvironment.getApplication();
        store = new WidgetStore(context);
        samples = new JSONObject(new String(Files.readAllBytes(new File("../../scripts/widget-samples.json").toPath()), StandardCharsets.UTF_8));
    }

    private void give(String set) throws Exception {
        store.connect("id", "key", "https://emilynailbar.gr/api/widget", "agent");
        store.prefs.edit().putString("data", now(samples.getJSONObject(set)).toString()).putString("client", now(samples.getJSONObject("client")).toString()).commit();
    }

    /** The samples are from January 2027; this moves every time in them to now. */
    private JSONObject now(JSONObject x) throws Exception {
        long move = System.currentTimeMillis() / 1000 - samples.getLong("now");
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("\"(until|made)\":(\\d+)").matcher(x.toString());
        StringBuffer out = new StringBuffer();
        while (m.find()) m.appendReplacement(out, "\"" + m.group(1) + "\":" + (Long.parseLong(m.group(2)) + move));
        return new JSONObject(m.appendTail(out).toString());
    }

    private View view(String kind, int w, int h) {
        float dp = context.getResources().getDisplayMetrics().density;
        FrameLayout parent = new FrameLayout(context);
        View v = WidgetDraw.draw(context, kind, w, h).apply(context, parent);
        parent.addView(v);
        // Phones give a widget a little more than the size it is drawn for.
        int pw = Math.round((w + (w > 200 ? 90 : 55)) * dp), ph = Math.round((h + (h < 100 ? 40 : 10)) * dp);
        parent.measure(View.MeasureSpec.makeMeasureSpec(pw, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(ph, View.MeasureSpec.EXACTLY));
        parent.layout(0, 0, pw, ph);
        return parent;
    }

    private static String text(View v) {
        if (v.getVisibility() != View.VISIBLE) return "";
        if (v instanceof TextView) return ((TextView) v).getText() + "\n";
        StringBuilder s = new StringBuilder();
        if (v instanceof ViewGroup) for (int i = 0; i < ((ViewGroup) v).getChildCount(); i++) s.append(text(((ViewGroup) v).getChildAt(i)));
        return s.toString();
    }

    private void save(String name, View v) throws Exception {
        Bitmap b = Bitmap.createBitmap(v.getWidth(), v.getHeight(), Bitmap.Config.ARGB_8888);
        v.draw(new Canvas(b));
        File f = new File("../../build/widgets/android/" + name + ".png");
        f.getParentFile().mkdirs();
        try (FileOutputStream out = new FileOutputStream(f)) {
            b.compress(Bitmap.CompressFormat.PNG, 100, out);
        }
    }

    /** Every line that is on the widget is really inside it. */
    private static void inside(View root, View v, String name) {
        if (v.getVisibility() != View.VISIBLE) return;
        if (v instanceof TextView && ((TextView) v).length() > 0) {
            int[] at = new int[2];
            for (View p = v; p != root; p = (View) p.getParent()) { at[0] += p.getLeft(); at[1] += p.getTop(); }
            assertTrue(name + " cut off: " + ((TextView) v).getText(), at[1] >= 0 && at[1] + v.getHeight() <= root.getHeight() && v.getHeight() > 0 && v.getWidth() > 0);
        }
        if (v instanceof ViewGroup) for (int i = 0; i < ((ViewGroup) v).getChildCount(); i++) inside(root, ((ViewGroup) v).getChildAt(i), name);
    }

    @Test
    public void everySize() throws Exception {
        for (String set : new String[] { "admin", "quiet" }) {
            give(set);
            for (String kind : KINDS) for (int[] s : SIZES) {
                String name = set + "-" + kind + "-" + s[0] + "x" + s[1];
                View v = view(kind, s[0], s[1]);
                save(name, v);
                inside(v, v, name);
            }
        }
    }

    @Test
    @Config(qualifiers = "el-w411dp-h914dp-night-xxhdpi")
    public void dark() throws Exception {
        give("admin");
        for (String kind : KINDS) save("dark-" + kind, view(kind, 230, 260));
    }

    @Test
    public void notConnected() throws Exception {
        for (String kind : KINDS) {
            View v = view(kind, 100, 90);
            save("empty-" + kind, v);
            inside(v, v, kind);
        }
        assertTrue(text(view("today", 230, 260)).contains("Widgets"));
        assertTrue(text(view("client", 230, 90)).contains("Κλείσε ραντεβού"));
    }

    @Test
    public void yesterdaysNumbersAreNotShown() throws Exception {
        give("admin");
        store.prefs.edit().putString("data", store.data().put("until", System.currentTimeMillis() / 1000 - 1).toString()).commit();
        String t = text(view("today", 230, 260));
        assertFalse(t, t.contains("18"));
        assertTrue(t, t.contains("Περιμένει"));
    }

    @Test
    public void appointmentsLeaveAtTheirTime() throws Exception {
        give("admin");
        JSONObject data = store.data();
        assertTrue(text(view("today", 100, 90)).contains("11:30"));
        data.getJSONObject("cards").getJSONObject("today").getJSONArray("rows").getJSONObject(0).put("until", System.currentTimeMillis() / 1000 - 1);
        store.prefs.edit().putString("data", data.toString()).commit();
        String t = text(view("today", 100, 90));
        assertTrue(t, !t.contains("11:30") && t.contains("11:45"));
        JSONObject mine = WidgetStore.parse(store.text("client"));
        mine.getJSONArray("rows").getJSONObject(0).put("until", 1);
        store.prefs.edit().putString("client", mine.toString()).commit();
        assertTrue(text(view("client", 100, 90)).contains("28"));
        mine.getJSONArray("rows").getJSONObject(1).put("until", 1);
        store.prefs.edit().putString("client", mine.toString()).commit();
        assertTrue(text(view("client", 100, 90)).contains("Κλείσε ραντεβού"));
    }

    @Test
    public void clientsDoNotSeeTheAdminWidgets() {
        android.content.pm.PackageManager pm = context.getPackageManager();
        Intent update = new Intent(android.appwidget.AppWidgetManager.ACTION_APPWIDGET_UPDATE).setPackage(context.getPackageName());
        assertEquals(1, pm.queryBroadcastReceivers(update, 0).size());
        SalonWidget.showAdmin(context);
        assertEquals(6, pm.queryBroadcastReceivers(update, 0).size());
    }

    @Test
    public void asksOnlyWhenItIsTime() throws Exception {
        JobScheduler jobs = context.getSystemService(JobScheduler.class);
        WidgetJob.ask(context, true);
        assertEquals("no key, no request", 0, jobs.getAllPendingJobs().size());
        give("admin");
        WidgetJob.ask(context, false);
        assertEquals("fresh numbers", 0, jobs.getAllPendingJobs().size());
        store.prefs.edit().putString("data", store.data().put("made", System.currentTimeMillis() / 1000 - 1600).toString()).commit();
        WidgetJob.ask(context, false);
        assertEquals(1, jobs.getAllPendingJobs().size());
        assertEquals(JobInfo.NETWORK_TYPE_ANY, jobs.getAllPendingJobs().get(0).getNetworkType());
        store.disconnect();
        assertEquals("", store.text("key") + store.text("data"));
    }
}
