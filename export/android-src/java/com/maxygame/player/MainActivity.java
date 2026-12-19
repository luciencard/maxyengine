package com.maxygame.player;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Map;

/** Jeu MaxyEngine sur Android : une page plein écran qui lit les fichiers du jeu livrés dans l'application (assets/www). */
public class MainActivity extends Activity {
  // Adresse réservée par Google aux fichiers d'une application : rien ne part sur Internet
  private static final String HOTE = "appassets.androidplatform.net";
  private static final Map<String, String> TYPES = new HashMap<>();
  static {
    String[] t = { "html", "text/html", "js", "text/javascript", "mjs", "text/javascript", "css", "text/css", "json", "application/json", "svg", "image/svg+xml", "png", "image/png",
      "jpg", "image/jpeg", "jpeg", "image/jpeg", "gif", "image/gif", "webp", "image/webp", "wav", "audio/wav", "mp3", "audio/mpeg", "ogg", "audio/ogg", "m4a", "audio/mp4",
      "woff", "font/woff", "woff2", "font/woff2", "ttf", "font/ttf", "wasm", "application/wasm", "glb", "model/gltf-binary", "gltf", "model/gltf+json", "mp4", "video/mp4", "webm", "video/webm" };
    for (int i = 0; i < t.length; i += 2) TYPES.put(t[i], t[i + 1]);
  }
  private FrameLayout racine;
  private WebView vue;

  @Override protected void onCreate(Bundle etat) {
    super.onCreate(etat);
    getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    racine = new FrameLayout(this);
    racine.setBackgroundColor(Color.rgb(13, 15, 20));
    setContentView(racine);
    if ((getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0) WebView.setWebContentsDebuggingEnabled(true);
    ouvrir();
    pleinEcran();
  }

  @SuppressLint("SetJavaScriptEnabled")
  private void ouvrir() {
    vue = new WebView(this);
    vue.setBackgroundColor(Color.rgb(13, 15, 20));
    vue.setOverScrollMode(View.OVER_SCROLL_NEVER);
    vue.setVerticalScrollBarEnabled(false);
    vue.setHorizontalScrollBarEnabled(false);
    vue.setLongClickable(false);
    vue.setOnLongClickListener(v -> true);
    WebSettings s = vue.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    s.setMediaPlaybackRequiresUserGesture(false);
    s.setAllowFileAccess(false);
    s.setAllowContentAccess(false);
    s.setSupportZoom(false);
    s.setTextZoom(100);
    vue.setWebChromeClient(new WebChromeClient());
    vue.setWebViewClient(new WebViewClient() {
      @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
        Uri u = r.getUrl();
        return HOTE.equals(u.getHost()) ? fichier(u.getPath()) : null;
      }
      @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
        Uri u = r.getUrl();
        if (HOTE.equals(u.getHost())) return false;
        // Navigateur seulement pour un lien touché par le joueur ; les pages internes du jeu (connexion…) se chargent sans le quitter
        if (!r.hasGesture()) return r.isForMainFrame();
        if ("https".equals(u.getScheme())) { try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception e) { /* aucun navigateur */ } }
        return true;
      }
      // Mémoire pleine : le jeu redémarre au lieu de fermer l'application
      @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
        racine.removeView(v); v.destroy();
        if (v == vue) ouvrir();
        return true;
      }
    });
    racine.addView(vue, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    vue.loadUrl("https://" + HOTE + "/jouer.html");
    vue.requestFocus();
  }

  private WebResourceResponse fichier(String chemin) {
    Map<String, String> h = new HashMap<>();
    h.put("Cache-Control", "no-cache");
    if (chemin == null || chemin.contains("..")) chemin = "/";
    if (chemin.equals("/")) chemin = "/jouer.html";
    String ext = chemin.substring(chemin.lastIndexOf('.') + 1).toLowerCase(java.util.Locale.ROOT);
    String type = TYPES.containsKey(ext) ? TYPES.get(ext) : "application/octet-stream";
    try {
      InputStream in = getAssets().open("www" + chemin, android.content.res.AssetManager.ACCESS_STREAMING);
      boolean texte = type.startsWith("text/") || type.equals("application/json") || type.equals("image/svg+xml");
      return new WebResourceResponse(type, texte ? "utf-8" : null, 200, "OK", h, in);
    } catch (IOException e) {
      return new WebResourceResponse("text/plain", "utf-8", 404, "Introuvable", h, new ByteArrayInputStream(new byte[0]));
    }
  }

  private void pleinEcran() {
    if (Build.VERSION.SDK_INT >= 30) {
      getWindow().setDecorFitsSystemWindows(false);
      WindowInsetsController c = getWindow().getInsetsController();
      if (c != null) { c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE); c.hide(WindowInsets.Type.systemBars()); }
    } else {
      getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
        | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
    }
  }

  @Override public void onWindowFocusChanged(boolean oui) { super.onWindowFocusChanged(oui); if (oui) pleinEcran(); }
  @Override protected void onPause() { super.onPause(); if (vue != null) { vue.onPause(); vue.pauseTimers(); } }
  @Override protected void onResume() { super.onResume(); if (vue != null) { vue.onResume(); vue.resumeTimers(); } pleinEcran(); }
  @Override protected void onDestroy() { if (vue != null) { racine.removeView(vue); vue.destroy(); vue = null; } super.onDestroy(); }
  @Override public void onBackPressed() { moveTaskToBack(true); }
}
