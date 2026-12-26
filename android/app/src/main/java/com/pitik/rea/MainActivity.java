package com.pitik.rea;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Bundle;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {

    private static final String PREFS_UPDATER = "pitik_updater";
    private static final String KEY_WEB_VERSION = "web_version";
    private static final long MAX_ZIP_BYTES = 40L * 1024 * 1024;
    private static final int MAX_ZIP_ENTRIES = 500;

    private volatile boolean updating = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // Le telephone reste fixe dans le boitier du PC : l'ecran ne doit jamais s'eteindre.
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        EdgeToEdge.enable(this);
        hideSystemBars();
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().addJavascriptInterface(new NativeBridge(), "PitikNav");
        }
        applySavedWebUpdate();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemBars();
    }

    /** Le telephone reste dans le boitier du PC : les barres Android restent toujours masquees. */
    private void hideSystemBars() {
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        WindowInsetsControllerCompat controller =
            WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        controller.setSystemBarsBehavior(
            WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        controller.hide(WindowInsetsCompat.Type.systemBars());
    }

    // ---------- Mise a jour automatique de l'interface (archive web) ----------

    private File getUpdateRoot() {
        return new File(getFilesDir(), "webupdate");
    }

    private File getWwwDir() {
        return new File(getUpdateRoot(), "www");
    }

    private String apkVersionName() {
        try {
            return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
        } catch (Exception e) {
            return "";
        }
    }

    /** Version de l'interface installee automatiquement, ou "" si l'interface de l'APK est utilisee. */
    private String activeWebVersion() {
        String v = getSharedPreferences(PREFS_UPDATER, Context.MODE_PRIVATE).getString(KEY_WEB_VERSION, "");
        if (v == null || v.isEmpty()) return "";
        File www = getWwwDir();
        if (!new File(www, "index.html").isFile()) return "";
        if (compareVersions(v, apkVersionName()) <= 0) return "";
        return v;
    }

    /**
     * Au demarrage : si une interface telechargee est plus recente que celle de l'APK,
     * on la sert depuis le stockage de l'application. Sinon on nettoie l'ancienne archive.
     */
    private void applySavedWebUpdate() {
        String v = activeWebVersion();
        if (v.isEmpty()) {
            SharedPreferences prefs = getSharedPreferences(PREFS_UPDATER, Context.MODE_PRIVATE);
            if (!prefs.getString(KEY_WEB_VERSION, "").isEmpty()) {
                prefs.edit().remove(KEY_WEB_VERSION).apply();
                deleteRecursive(getUpdateRoot());
            }
            return;
        }
        if (getBridge() != null) {
            getBridge().setServerBasePath(getWwwDir().getAbsolutePath());
        }
    }

    /** Commande native pour le plein ecran, la luminosite, les liens et les mises a jour. */
    public class NativeBridge {

        @JavascriptInterface
        public void setFullscreen(final boolean enabled) {
            runOnUiThread(() -> {
                WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
                WindowInsetsControllerCompat controller =
                    WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
                if (enabled) {
                    controller.setSystemBarsBehavior(
                        WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                    controller.hide(WindowInsetsCompat.Type.systemBars());
                } else {
                    controller.show(WindowInsetsCompat.Type.systemBars());
                }
            });
        }

        @JavascriptInterface
        public void setBrightness(final float value) {
            runOnUiThread(() -> {
                WindowManager.LayoutParams lp = getWindow().getAttributes();
                if (value < 0) {
                    lp.screenBrightness = WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE;
                } else {
                    lp.screenBrightness = Math.max(0.01f, Math.min(1f, value));
                }
                getWindow().setAttributes(lp);
            });
        }

        @JavascriptInterface
        public void openUrl(final String url) {
            runOnUiThread(() -> {
                try {
                    Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(intent);
                } catch (Exception ignored) {
                }
            });
        }

        /** Version de l'interface telechargee automatiquement ("" si interface de l'APK). */
        @JavascriptInterface
        public String getWebVersion() {
            return activeWebVersion();
        }

        /** Version de l'APK installe (partie Android). */
        @JavascriptInterface
        public String getApkVersion() {
            return apkVersionName();
        }

        /**
         * Telecharge l'archive web d'une nouvelle version, la verifie, la remplace puis
         * recharge l'application : aucune confirmation sur le telephone.
         */
        @JavascriptInterface
        public void installWebUpdate(final String url, final String version) {
            if (updating) return;
            updating = true;
            new Thread(() -> {
                File root = getUpdateRoot();
                File tmp = new File(root, "www_new");
                File zip = new File(root, "update.zip");
                try {
                    if (url == null || !(url.startsWith("https://") || url.startsWith("http://"))) {
                        throw new IOException("Adresse de mise a jour invalide");
                    }
                    if (!url.contains("github.com")) {
                        throw new IOException("Adresse de mise a jour refusee");
                    }
                    if (version == null || version.trim().isEmpty()) {
                        throw new IOException("Version manquante");
                    }
                    if (!root.exists() && !root.mkdirs()) {
                        throw new IOException("Stockage indisponible");
                    }
                    deleteRecursive(tmp);
                    download(url, zip);
                    unzip(zip, tmp);
                    zip.delete();
                    if (!new File(tmp, "index.html").isFile()) {
                        throw new IOException("Archive de mise a jour incomplete");
                    }
                    File www = getWwwDir();
                    deleteRecursive(www);
                    if (!tmp.renameTo(www)) {
                        throw new IOException("Installation de la mise a jour impossible");
                    }
                    getSharedPreferences(PREFS_UPDATER, Context.MODE_PRIVATE)
                        .edit()
                        .putString(KEY_WEB_VERSION, version.trim())
                        .commit();
                    runOnUiThread(() -> {
                        updating = false;
                        if (getBridge() != null) {
                            getBridge().setServerBasePath(www.getAbsolutePath());
                        }
                    });
                } catch (Exception e) {
                    updating = false;
                    deleteRecursive(tmp);
                    zip.delete();
                    final String msg = e.getMessage() == null ? "Mise a jour impossible" : e.getMessage();
                    runOnUiThread(() -> {
                        WebView wv = getBridge() != null ? getBridge().getWebView() : null;
                        if (wv != null) {
                            String js = "window.__pitikUpdateError && window.__pitikUpdateError("
                                + JSONObject.quote(msg) + ")";
                            wv.evaluateJavascript(js, null);
                        }
                    });
                }
            }, "pitik-updater").start();
        }
    }

    private void download(String urlStr, File dest) throws IOException {
        HttpURLConnection conn = null;
        try {
            URL url = new URL(urlStr);
            for (int i = 0; i < 6; i++) {
                conn = (HttpURLConnection) url.openConnection();
                conn.setInstanceFollowRedirects(false);
                conn.setConnectTimeout(15000);
                conn.setReadTimeout(60000);
                conn.setRequestProperty("User-Agent", "PitikappRea");
                int code = conn.getResponseCode();
                if (code == 301 || code == 302 || code == 303 || code == 307 || code == 308) {
                    String loc = conn.getHeaderField("Location");
                    conn.disconnect();
                    if (loc == null) throw new IOException("Redirection invalide");
                    url = new URL(url, loc);
                    continue;
                }
                if (code != 200) throw new IOException("Telechargement impossible (" + code + ")");
                long total = 0;
                try (InputStream in = conn.getInputStream(); FileOutputStream out = new FileOutputStream(dest)) {
                    byte[] buf = new byte[16384];
                    int n;
                    while ((n = in.read(buf)) > 0) {
                        total += n;
                        if (total > MAX_ZIP_BYTES) throw new IOException("Archive trop grosse");
                        out.write(buf, 0, n);
                    }
                }
                return;
            }
            throw new IOException("Trop de redirections");
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private static void unzip(File zipFile, File destDir) throws IOException {
        if (!destDir.mkdirs() && !destDir.isDirectory()) throw new IOException("Dossier impossible");
        String destPath = destDir.getCanonicalPath() + File.separator;
        long total = 0;
        int count = 0;
        try (ZipInputStream zis = new ZipInputStream(new BufferedInputStream(new FileInputStream(zipFile)))) {
            ZipEntry entry;
            byte[] buf = new byte[16384];
            while ((entry = zis.getNextEntry()) != null) {
                if (entry.isDirectory()) continue;
                if (++count > MAX_ZIP_ENTRIES) throw new IOException("Archive invalide");
                String name = entry.getName().replace('\\', '/');
                if (name.startsWith("/") || name.contains("../")) throw new IOException("Archive invalide");
                File outFile = new File(destDir, name);
                String outPath = outFile.getCanonicalPath();
                if (!outPath.startsWith(destPath)) throw new IOException("Archive invalide");
                File parent = outFile.getParentFile();
                if (parent != null && !parent.exists() && !parent.mkdirs()) throw new IOException("Dossier impossible");
                try (FileOutputStream out = new FileOutputStream(outFile)) {
                    int n;
                    while ((n = zis.read(buf)) > 0) {
                        total += n;
                        if (total > MAX_ZIP_BYTES * 2) throw new IOException("Archive trop grosse");
                        out.write(buf, 0, n);
                    }
                }
            }
        }
    }

    private static void deleteRecursive(File f) {
        if (f == null || !f.exists()) return;
        if (f.isDirectory()) {
            File[] kids = f.listFiles();
            if (kids != null) {
                for (File k : kids) deleteRecursive(k);
            }
        }
        f.delete();
    }

    private static int parseIntSafe(String s) {
        try {
            return Integer.parseInt(s.trim());
        } catch (Exception e) {
            return 0;
        }
    }

    /** Compare deux numeros de version (1.10.0 > 1.9.0), comme compareVersions cote application. */
    private static int compareVersions(String a, String b) {
        String[] pa = String.valueOf(a == null ? "" : a).replaceFirst("^[vV]", "").split("[.+-]");
        String[] pb = String.valueOf(b == null ? "" : b).replaceFirst("^[vV]", "").split("[.+-]");
        int n = Math.max(pa.length, pb.length);
        for (int i = 0; i < n; i++) {
            int va = i < pa.length ? parseIntSafe(pa[i]) : 0;
            int vb = i < pb.length ? parseIntSafe(pb[i]) : 0;
            if (va != vb) return va > vb ? 1 : -1;
        }
        return 0;
    }
}
