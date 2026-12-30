package com.bismarkkoima.liquideq;

import android.annotation.SuppressLint;
import android.content.Context;
import android.content.MutableContextWrapper;
import android.graphics.Color;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;

/**
 * Owns the player page for the life of the process, not of the screen. The activity only borrows
 * the view, so closing the activity leaves the music playing.
 */
final class PlayerHost {
    private static final String ORIGIN = "https://liquid-glass-equalizer.invalid/";
    @SuppressLint("StaticFieldLeak") // Holds the application context whenever no activity is attached.
    private static WebView web;
    @SuppressLint("StaticFieldLeak")
    private static MainActivity activity;
    private static final Handler MAIN = new Handler(Looper.getMainLooper());

    private PlayerHost() {}

    static void attach(MainActivity a, ViewGroup parent) {
        activity = a;
        if (web == null) create(a.getApplicationContext());
        ((MutableContextWrapper) web.getContext()).setBaseContext(a);
        if (web.getParent() != null) ((ViewGroup) web.getParent()).removeView(web);
        parent.addView(web, new ViewGroup.LayoutParams(-1, -1));
    }

    static void detach(MainActivity a) {
        if (activity != a) return; // A newer screen already took over.
        activity = null;
        if (web == null) return;
        if (web.getParent() != null) ((ViewGroup) web.getParent()).removeView(web);
        ((MutableContextWrapper) web.getContext()).setBaseContext(a.getApplicationContext());
    }

    /** Runs a player command: toggle, pause, next, previous, on, off. */
    static void command(String c) {
        if (web != null) web.evaluateJavascript("window.nativeCommand&&nativeCommand('" + c + "')", null);
    }

    @SuppressLint("SetJavaScriptEnabled") // Only the page packed inside the app is ever loaded.
    private static void create(Context app) {
        web = new WebView(new MutableContextWrapper(app));
        web.setBackgroundColor(Color.rgb(7, 9, 15));
        // Keep the page's process as important as ours, even with nothing on screen.
        web.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setTextZoom(100);
        web.addJavascriptInterface(new Bridge(app), "NativeEq");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                return true; // The app has no links; never leave the page.
            }

            @Override
            public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
                ViewGroup parent = (ViewGroup) v.getParent();
                if (parent != null) parent.removeView(v);
                v.destroy();
                web = null;
                EqService.playing(app, false, "", "");
                if (activity != null && parent != null) attach(activity, parent);
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> done, FileChooserParams p) {
                if (activity == null) return false;
                activity.pickSongs(done);
                return true;
            }
        });
        web.loadDataWithBaseURL(ORIGIN, page(app), "text/html", "utf-8", ORIGIN);
    }

    private static String page(Context c) {
        try (InputStream in = c.getAssets().open("index.html")) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[65536];
            for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
            return out.toString("UTF-8");
        } catch (IOException e) {
            throw new IllegalStateException("index.html is missing from the app", e);
        }
    }

    /** Called by src/native.ts on a background thread. */
    private static final class Bridge {
        private final Context app;

        Bridge(Context app) {
            this.app = app;
        }

        @JavascriptInterface
        public void apply(String json) {
            MAIN.post(() -> EqService.sound(app, json));
        }

        @JavascriptInterface
        public void playing(boolean playing, String title, String artist) {
            MAIN.post(() -> EqService.playing(app, playing, title, artist));
        }

        /** Makes other apps' sound dip three times using method 0 to 3. */
        @JavascriptInterface
        public void test(int method) {
            if (method < 0 || method >= EqService.METHODS.size()) return;
            MAIN.post(() -> EqService.test(app, EqService.METHODS.get(method)));
        }

        /** The user heard the test (or, with false, wants to be asked again). */
        @JavascriptInterface
        public void confirm(boolean heard) {
            EqService.prefs(app).edit().putBoolean("confirmed", heard).apply();
        }

        @JavascriptInterface
        public boolean confirmed() {
            return EqService.prefs(app).getBoolean("confirmed", false);
        }

        @JavascriptInterface
        public int method() {
            return EqService.METHODS.indexOf(EqService.method(app));
        }

        /** False when the notification switched the equalizer off while no page was loaded. */
        @JavascriptInterface
        public boolean isOn() {
            Sound s = Sound.parse(EqService.prefs(app).getString("sound", null));
            return s == null || s.on;
        }

        @JavascriptInterface
        public String status() {
            return EqService.status;
        }
    }
}
