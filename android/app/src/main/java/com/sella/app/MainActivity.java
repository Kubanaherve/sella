package com.sella.app;

import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(WhatsAppSharePlugin.class);
        registerPlugin(BluetoothPrinterPlugin.class);
        super.onCreate(savedInstanceState);
        // Splash and the first web frame are black. Light icons until the app asks otherwise.
        applySystemBars(true);
        View content = findViewById(android.R.id.content);
        if (content != null) {
            content.setBackgroundColor(Color.BLACK);
        }
        if (bridge != null) {
            WebView webView = bridge.getWebView();
            if (webView != null) {
                webView.setBackgroundColor(Color.BLACK);
                webView.addJavascriptInterface(new ChromeBridge(this), "SellaChrome");
            }
        }
    }

    /**
     * @param lightIcons true while the surface behind the bars is black (splash / language gate)
     */
    void applySystemBars(boolean lightIcons) {
        Window window = getWindow();
        if (window == null) return;
        int bar = lightIcons ? Color.BLACK : Color.TRANSPARENT;
        window.setStatusBarColor(bar);
        window.setNavigationBarColor(bar);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.setStatusBarContrastEnforced(false);
            window.setNavigationBarContrastEnforced(false);
        }
        WindowCompat.setDecorFitsSystemWindows(window, false);
        View decor = window.getDecorView();
        decor.setBackgroundColor(Color.BLACK);
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, decor);
        if (controller != null) {
            controller.setAppearanceLightStatusBars(!lightIcons);
            controller.setAppearanceLightNavigationBars(!lightIcons);
        }
    }

    public static final class ChromeBridge {
        private final MainActivity activity;

        ChromeBridge(MainActivity activity) {
            this.activity = activity;
        }

        @JavascriptInterface
        public void setLightIcons(boolean lightIcons) {
            activity.runOnUiThread(() -> activity.applySystemBars(lightIcons));
        }
    }
}
