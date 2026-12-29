package gr.emilynailbar.app;

import android.content.Intent;
import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    static final String OPEN = "gr.emilynailbar.app.OPEN";

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(SalonCalendarPlugin.class);
        registerPlugin(SalonWidgetsPlugin.class);
        super.onCreate(savedInstanceState);
        // The phone's back button goes one page back, and leaves the app from the first page.
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView web = getBridge() == null ? null : getBridge().getWebView();
                if (web != null && web.canGoBack()) web.goBack();
                else moveTaskToBack(true);
            }
        });
    }

    /** Capacitor also calls this when the app has just started. */
    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        openFromWidget(intent);
    }

    @Override
    public void onStop() {
        super.onStop();
        // What was just changed in the admin shows on the widgets too.
        WidgetJob.ask(this, true);
    }

    /** A tapped widget opens its page. Other apps can send this too, so only pages of the site are accepted. */
    private void openFromWidget(Intent intent) {
        // Not again when the phone brings the app back from the list of recent apps.
        if (intent != null && (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return;
        String path = intent != null && OPEN.equals(intent.getAction()) ? intent.getStringExtra("path") : null;
        if (path == null || !path.matches("/([a-z][a-z/-]*)?(#[a-z]+)?") || getBridge() == null || getBridge().getServerUrl() == null) return;
        intent.setAction(Intent.ACTION_MAIN); // once
        getBridge().getWebView().loadUrl(getBridge().getServerUrl().replaceAll("/+$", "") + path);
    }
}
