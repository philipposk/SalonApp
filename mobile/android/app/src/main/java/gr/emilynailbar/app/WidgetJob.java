package gr.emilynailbar.app;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;

/** Fetches the admin numbers in the background, only when the phone has internet. */
public class WidgetJob extends JobService {
    private static final int ID = 7301;

    /** Asks for fresh numbers. Without force, only when the last answer says it is time. */
    static void ask(Context context, boolean force) {
        WidgetStore store = new WidgetStore(context);
        if (!store.connected()) return;
        JSONObject last = store.data();
        long now = System.currentTimeMillis() / 1000;
        if (!force && last != null && now < last.optLong("until") && now < last.optLong("made") + last.optLong("refresh") && now >= last.optLong("made") - 300) return;
        JobScheduler jobs = context.getSystemService(JobScheduler.class);
        // Every kind of widget asks at the same moment; one answer serves them all.
        if (!force && jobs.getPendingJob(ID) != null) return;
        jobs.schedule(new JobInfo.Builder(ID, new ComponentName(context, WidgetJob.class))
            .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
            .setBackoffCriteria(5 * 60_000, JobInfo.BACKOFF_POLICY_EXPONENTIAL)
            .build());
    }

    static void stop(Context context) {
        context.getSystemService(JobScheduler.class).cancel(ID);
    }

    @Override
    public boolean onStartJob(JobParameters params) {
        new Thread(() -> {
            boolean again = false;
            WidgetStore store = new WidgetStore(this);
            String key = store.text("key");
            try {
                String answer = fetch(store.text("url"), key, store.text("agent"));
                // Signed out or connected anew while waiting: this answer belongs to the old key.
                if (key.equals(store.text("key"))) {
                    if (answer == null) store.disconnect();
                    else store.prefs.edit().putString("data", answer).apply();
                }
            } catch (IOException | RuntimeException e) {
                again = store.connected(); // the last numbers stay until then
            }
            SalonWidget.drawAll(this);
            jobFinished(params, again);
        }).start();
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters params) {
        return true;
    }

    /** The answer, or null when the key is no longer valid. */
    private static String fetch(String url, String key, String agent) throws IOException {
        HttpURLConnection web = (HttpURLConnection) new URL(url).openConnection();
        try {
            web.setConnectTimeout(15_000);
            web.setReadTimeout(15_000);
            web.setInstanceFollowRedirects(false);
            web.setRequestProperty("Authorization", "Bearer " + key);
            web.setRequestProperty("User-Agent", agent);
            web.setRequestProperty("Accept", "application/json");
            int code = web.getResponseCode();
            if (code == 401) return null;
            if (code != 200) throw new IOException("HTTP " + code);
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            try (InputStream in = web.getInputStream()) {
                byte[] part = new byte[8192];
                for (int n; (n = in.read(part)) > 0; ) {
                    out.write(part, 0, n);
                    if (out.size() > 200_000) throw new IOException("Too long");
                }
            }
            String text = new String(out.toByteArray(), StandardCharsets.UTF_8);
            JSONObject json = WidgetStore.parse(text);
            if (json == null || json.optInt("v") != 1 || json.optJSONObject("cards") == null) throw new IOException("Not the widgets' answer");
            return text;
        } finally {
            web.disconnect();
        }
    }
}
