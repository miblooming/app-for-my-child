package cn.codex.reversi;

import android.app.Activity;
import android.graphics.Color;
import android.graphics.Insets;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Collections;

public final class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String START = "https://" + HOST + "/index.html";
    private static final int PAPER = Color.rgb(247, 244, 235);
    private WebView web;
    private GameAudio audio;

    @Override public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        audio = new GameAudio(this);
        setVolumeControlStream(AudioManager.STREAM_MUSIC);
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(PAPER);
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener((view, insets) -> {
                Insets safe = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                view.setPadding(safe.left, safe.top, safe.right, safe.bottom);
                return WindowInsets.CONSUMED;
            });
        }

        web = new WebView(this);
        web.setBackgroundColor(PAPER);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        web.addJavascriptInterface(new AudioBridge(), "ReversiAudio");
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !START.equals(request.getUrl().toString());
            }

            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if ("https".equals(uri.getScheme()) && HOST.equals(uri.getAuthority())) {
                    String path = uri.getPath();
                    String mime = null;
                    if ("/index.html".equals(path)) mime = "text/html";
                    if ("/styles.css".equals(path)) mime = "text/css";
                    if ("/engine.js".equals(path) || "/app.js".equals(path) ||
                            "/ai.js".equals(path) || "/ai-worker.js".equals(path)) mime = "text/javascript";
                    if (mime != null) {
                        try {
                            return new WebResourceResponse(mime, "UTF-8", getAssets().open("www" + path));
                        } catch (IOException error) {
                            return missingResource();
                        }
                    }
                }
                return missingResource();
            }
        });
        root.addView(web, new FrameLayout.LayoutParams(-1, -1));
        setContentView(root);
        root.requestApplyInsets();
        web.loadUrl(START);
    }

    private static WebResourceResponse missingResource() {
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
                Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
    }

    @Override public void onBackPressed() {
        web.evaluateJavascript("Boolean(window.handleAndroidBack && window.handleAndroidBack())", handled -> {
            if (!"true".equals(handled) && !isFinishing()) moveTaskToBack(true);
        });
    }

    @Override protected void onResume() {
        super.onResume();
        audio.setForeground(true);
    }

    @Override protected void onPause() {
        audio.setForeground(false);
        super.onPause();
    }

    public final class AudioBridge {
        @JavascriptInterface public void configure(boolean music, boolean effects) {
            runOnUiThread(() -> { if (audio != null) audio.configure(music, effects); });
        }

        @JavascriptInterface public void playMove() {
            runOnUiThread(() -> { if (audio != null) audio.playMove(); });
        }

        @JavascriptInterface public void announce(String clip, int token) {
            runOnUiThread(() -> {
                if (audio == null) return;
                audio.announce(clip, () -> {
                    if (token > 0 && web != null) {
                        web.evaluateJavascript("window.reversiAnnouncementFinished(" + token + ")", null);
                    }
                });
            });
        }

        @JavascriptInterface public void stopAnnouncement() {
            runOnUiThread(() -> { if (audio != null) audio.stopAnnouncement(); });
        }
    }

    @Override protected void onDestroy() {
        audio.close();
        audio = null;
        if (web != null) {
            ((FrameLayout) web.getParent()).removeView(web);
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }
}
