package com.pitik.rea;

import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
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
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {

    static final String PREFS_UPDATER = "pitik_updater";
    static final String KEY_APK_RELAUNCH = "apk_relaunch";
    private static final String KEY_WEB_VERSION = "web_version";
    private static final long MAX_ZIP_BYTES = 40L * 1024 * 1024;
    private static final long MAX_APK_BYTES = 160L * 1024 * 1024;
    private static final int MAX_ZIP_ENTRIES = 500;

    /** Activite en cours : utilisee par ApkInstallReceiver pour informer l'interface. */
    static volatile MainActivity current;

    private volatile boolean updating = false;
    private volatile boolean apkUpdating = false;
    // Vrai quand les reglages « Affichage par-dessus les autres applications » ont deja ete proposes.
    private boolean overlayPrompted = false;
    // Mise a jour APK en attente d'une autorisation Android (reprise au retour des reglages).
    private volatile String pendingApkUrl = null;
    private volatile String pendingApkVersion = null;
    private volatile String pendingApkFrom = null;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        current = this;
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
    public void onDestroy() {
        if (current == this) current = null;
        super.onDestroy();
    }

    @Override
    public void onResume() {
        super.onResume();
        // Retour des reglages Android (autorisations) : la mise a jour continue toute seule.
        if (apkUpdating) return;
        final String url = pendingApkUrl;
        final String version = pendingApkVersion;
        final String from = pendingApkFrom;
        if (url == null || version == null || from == null) return;
        startApkFlow(url, version, from);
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
         * Met a jour l'application Android elle-meme : telecharge l'APK de la nouvelle version,
         * verifie sa signature puis ouvre l'installation Android (silencieuse sur Android 12+
         * quand le systeme l'autorise, sinon fenetre « Mettre a jour »).
         */
        @JavascriptInterface
        public void installApkUpdate(final String url, final String version) {
            if (apkUpdating) return;
            startApkFlow(url, version, "");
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

    // ---------- Mise a jour de l'application Android (APK) ----------

    /**
     * Prepare la mise a jour de l'APK : autorisations Android une seule fois (affichage
     * par-dessus pour le redemarrage automatique, puis installation d'applications inconnues),
     * ensuite telechargement et installation. from = autorisation attendue au retour des reglages.
     */
    private void startApkFlow(final String url, final String version, final String from) {
        final boolean returning = "overlay".equals(from) || "permission".equals(from);
        if (!returning && !Settings.canDrawOverlays(MainActivity.this) && !overlayPrompted) {
            // Redemarrage automatique apres l'installation : Android l'autorise si l'application
            // peut afficher par-dessus les autres (propose une seule fois, facultatif).
            overlayPrompted = true;
            setPendingApk(url, version, "overlay");
            openAppSettings(Settings.ACTION_MANAGE_OVERLAY_PERMISSION);
            sendApkStatus("overlay", -1, "");
            return;
        }
        if (!getPackageManager().canRequestPackageInstalls()) {
            if (!"permission".equals(from)) {
                setPendingApk(url, version, "permission");
                openAppSettings(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES);
                sendApkStatus("permission", -1, "");
                return;
            }
            // Retour des reglages sans avoir autorise : on attend que l'utilisateur autorise.
            setPendingApk(url, version, "permission");
            sendApkStatus("permission", -1,
                "Autorisez « Installer des applications inconnues » pour Pitikapp, puis revenez ou touchez « R\u00e9essayer ».");
            return;
        }
        clearPendingApk();
        apkUpdating = true;
        sendApkStatus("downloading", -1, "");
        new Thread(() -> {
            File dir = new File(getCacheDir(), "apkupdate");
            File apk = new File(dir, "update.apk");
            try {
                if (url == null || version == null || version.trim().isEmpty()
                    || !isAllowedApkUrl(Uri.parse(url), true)) {
                    throw new IOException("Adresse de mise a jour refusee");
                }
                if (!dir.exists() && !dir.mkdirs()) throw new IOException("Stockage indisponible");
                apk.delete();
                downloadApk(url, apk);
                checkApk(apk);
                installApkSession(apk);
            } catch (Exception e) {
                apkUpdating = false;
                apk.delete();
                clearRelaunchFlag();
                final String msg = e.getMessage() == null ? "Mise a jour impossible" : e.getMessage();
                sendApkStatus("error", -1, msg);
            }
        }, "pitik-apk-updater").start();
    }

    private void setPendingApk(String url, String version, String from) {
        pendingApkUrl = url;
        pendingApkVersion = version;
        pendingApkFrom = from;
    }

    private void clearPendingApk() {
        pendingApkUrl = null;
        pendingApkVersion = null;
        pendingApkFrom = null;
    }

    /** Ouvre un ecran de reglages Android pour Pitikapp (autorisation d'installation). */
    private void openAppSettings(final String action) {
        runOnUiThread(() -> {
            try {
                Intent i = new Intent(action, Uri.parse("package:" + getPackageName()));
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(i);
            } catch (Exception ignored) {
            }
        });
    }

    /** Adresse GitHub d'un APK (ou d'une redirection GitHub), toujours en HTTPS. */
    private static boolean isAllowedApkUrl(Uri u, boolean requireApkExt) {
        if (u == null) return false;
        if (!"https".equalsIgnoreCase(u.getScheme())) return false;
        String host = u.getHost();
        String path = u.getPath();
        if (host == null || path == null) return false;
        String h = host.toLowerCase();
        if (!(h.equals("github.com") || h.endsWith(".github.com") || h.endsWith(".githubusercontent.com"))) {
            return false;
        }
        return !requireApkExt || path.toLowerCase().endsWith(".apk");
    }

    /** Envoie un etat de la mise a jour APK a l'interface (thread quelconque). */
    private void sendApkStatus(final String state, final int progress, final String message) {
        runOnUiThread(() -> pushApkStatus(state, progress, message));
    }

    private void pushApkStatus(String state, int progress, String message) {
        WebView wv = getBridge() != null ? getBridge().getWebView() : null;
        if (wv == null) return;
        try {
            JSONObject o = new JSONObject();
            o.put("state", state);
            o.put("progress", progress);
            o.put("message", message == null ? "" : message);
            wv.evaluateJavascript(
                "window.__pitikApkStatus && window.__pitikApkStatus(" + JSONObject.quote(o.toString()) + ")",
                null);
        } catch (Exception ignored) {
        }
    }

    /** Appele par ApkInstallReceiver avec le resultat de l'installation Android. */
    static void onApkInstallStatus(final String state, final int progress, final String message) {
        final MainActivity activity = current;
        if (activity == null) return;
        if ("success".equals(state) || "cancelled".equals(state) || "error".equals(state)) {
            activity.apkUpdating = false;
        }
        if ("cancelled".equals(state) || "error".equals(state)) {
            activity.clearRelaunchFlag();
        }
        if (!"confirm".equals(state)) activity.clearPendingApk();
        activity.sendApkStatus(state, progress, message);
    }

    private void clearRelaunchFlag() {
        try {
            getSharedPreferences(PREFS_UPDATER, Context.MODE_PRIVATE)
                .edit().putBoolean(KEY_APK_RELAUNCH, false).commit();
        } catch (Exception ignored) {
        }
    }

    /** Telecharge l'APK avec la progression envoyee a l'interface. */
    private void downloadApk(String urlStr, File dest) throws IOException {
        HttpURLConnection conn = null;
        try {
            URL url = new URL(urlStr);
            boolean first = true;
            for (int i = 0; i < 8; i++) {
                if (!isAllowedApkUrl(Uri.parse(url.toString()), first)) {
                    throw new IOException("Adresse de mise a jour refusee");
                }
                first = false;
                conn = (HttpURLConnection) url.openConnection();
                conn.setInstanceFollowRedirects(false);
                conn.setConnectTimeout(15000);
                conn.setReadTimeout(120000);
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
                long total = conn.getContentLengthLong();
                long done = 0;
                long lastSent = 0;
                int lastPercent = -2;
                try (InputStream in = conn.getInputStream(); FileOutputStream out = new FileOutputStream(dest)) {
                    byte[] buf = new byte[32768];
                    int n;
                    while ((n = in.read(buf)) > 0) {
                        done += n;
                        if (done > MAX_APK_BYTES) throw new IOException("APK trop gros");
                        out.write(buf, 0, n);
                        long now = System.currentTimeMillis();
                        if (now - lastSent > 150) {
                            lastSent = now;
                            int pct = total > 0 ? (int) Math.min(99, (done * 100) / total) : -1;
                            if (pct != lastPercent) {
                                lastPercent = pct;
                                sendApkStatus("downloading", pct, "");
                            }
                        }
                    }
                }
                if (done < 1024) throw new IOException("APK vide");
                return;
            }
            throw new IOException("Trop de redirections");
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    /** Verifie que l'APK telecharge est bien Pitikapp, plus recent et signe avec la meme cle. */
    private void checkApk(File apk) throws IOException {
        PackageManager pm = getPackageManager();
        PackageInfo archive = apkPackageInfo(apk, pm);
        if (archive == null) throw new IOException("APK illisible");
        if (!getPackageName().equals(archive.packageName)) throw new IOException("Cet APK n'est pas Pitikapp");
        long newCode = Build.VERSION.SDK_INT >= 28 ? archive.getLongVersionCode() : archive.versionCode;
        PackageInfo installed;
        try {
            installed = Build.VERSION.SDK_INT >= 28
                ? pm.getPackageInfo(getPackageName(), PackageManager.GET_SIGNING_CERTIFICATES)
                : pm.getPackageInfo(getPackageName(), PackageManager.GET_SIGNATURES);
        } catch (Exception e) {
            throw new IOException("Application installee introuvable");
        }
        long curCode = Build.VERSION.SDK_INT >= 28 ? installed.getLongVersionCode() : installed.versionCode;
        if (newCode <= curCode) throw new IOException("Cette version n'est pas plus recente");
        String curSign = signerDigest(installed);
        String newSign = signerDigest(archive);
        if (curSign.isEmpty() || newSign.isEmpty() || !curSign.equals(newSign)) {
            throw new IOException("APK signe avec une autre cle : installation refusee");
        }
    }

    private static PackageInfo apkPackageInfo(File apk, PackageManager pm) {
        try {
            return Build.VERSION.SDK_INT >= 28
                ? pm.getPackageArchiveInfo(apk.getAbsolutePath(), PackageManager.GET_SIGNING_CERTIFICATES)
                : pm.getPackageArchiveInfo(apk.getAbsolutePath(), PackageManager.GET_SIGNATURES);
        } catch (Exception e) {
            return null;
        }
    }

    /** Empreinte SHA-256 du certificat de signature (meme cle avant et apres mise a jour). */
    private static String signerDigest(PackageInfo info) {
        try {
            Signature[] sigs = null;
            if (Build.VERSION.SDK_INT >= 28) {
                if (info.signingInfo != null) sigs = info.signingInfo.getApkContentsSigners();
            } else {
                sigs = info.signatures;
            }
            if (sigs == null || sigs.length == 0) return "";
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] d = md.digest(sigs[0].toByteArray());
            StringBuilder sb = new StringBuilder();
            for (byte b : d) sb.append(String.format("%02x", b));
            return sb.toString();
        } catch (Exception e) {
            return "";
        }
    }

    /** Confie l'APK au systeme Android (PackageInstaller) et lance l'installation. */
    private void installApkSession(File apk) throws IOException {
        PackageInstaller installer = getPackageManager().getPackageInstaller();
        PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(
            PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        params.setAppPackageName(getPackageName());
        params.setSize(apk.length());
        params.setInstallReason(PackageManager.INSTALL_REASON_USER);
        if (Build.VERSION.SDK_INT >= 31) {
            // Android 12 et plus : mise a jour silencieuse d'une application par elle-meme,
            // quand le systeme l'autorise (sinon il demande la confirmation « Mettre a jour »).
            params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
        }
        int sessionId;
        try {
            sessionId = installer.createSession(params);
        } catch (Exception e) {
            throw new IOException("Installation refusee par Android");
        }
        try (PackageInstaller.Session session = installer.openSession(sessionId)) {
            try (InputStream in = new FileInputStream(apk);
                 OutputStream out = session.openWrite("base.apk", 0, apk.length())) {
                byte[] buf = new byte[65536];
                int n;
                while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                session.fsync(out);
            }
            Intent status = new Intent(this, ApkInstallReceiver.class);
            status.setAction(ApkInstallReceiver.ACTION_STATUS);
            int flags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= 31) flags |= PendingIntent.FLAG_MUTABLE;
            PendingIntent pending = PendingIntent.getBroadcast(this, sessionId, status, flags);
            // Android rouvrira Pitikapp tout seul apres l'installation.
            getSharedPreferences(PREFS_UPDATER, Context.MODE_PRIVATE)
                .edit().putBoolean(KEY_APK_RELAUNCH, true).commit();
            session.commit(pending.getIntentSender());
        } catch (IOException e) {
            throw e;
        } catch (Exception e) {
            clearRelaunchFlag();
            throw new IOException("Installation impossible");
        }
        // L'APK est copie dans la session Android : le fichier telecharge peut etre supprime.
        apk.delete();
        sendApkStatus("installing", 100, "");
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
