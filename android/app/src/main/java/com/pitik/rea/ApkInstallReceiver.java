package com.pitik.rea;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import android.os.Build;

/**
 * Recut le resultat de l'installation Android (PackageInstaller).
 * - STATUS_PENDING_USER_ACTION : ouvre la fenetre de confirmation Android (« Mettre a jour »).
 * - STATUS_SUCCESS : la nouvelle version est installee.
 * - Echec ou annulation : previent l'interface.
 */
public class ApkInstallReceiver extends BroadcastReceiver {

    public static final String ACTION_STATUS = "com.pitik.rea.APK_INSTALL_STATUS";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || !ACTION_STATUS.equals(intent.getAction())) return;
        int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        String message = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE);
        if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            Intent confirm;
            if (Build.VERSION.SDK_INT >= 33) {
                confirm = intent.getParcelableExtra(Intent.EXTRA_INTENT, Intent.class);
            } else {
                confirm = intent.getParcelableExtra(Intent.EXTRA_INTENT);
            }
            if (confirm != null) {
                confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                try {
                    context.startActivity(confirm);
                } catch (Exception ignored) {
                }
            }
            MainActivity.onApkInstallStatus("confirm", -1, "");
        } else if (status == PackageInstaller.STATUS_SUCCESS) {
            MainActivity.onApkInstallStatus("success", 100, "");
        } else if (status == PackageInstaller.STATUS_FAILURE_ABORTED) {
            MainActivity.onApkInstallStatus("cancelled", -1, "");
        } else {
            String detail = message == null || message.trim().isEmpty() ? "" : " : " + message.trim();
            MainActivity.onApkInstallStatus("error", -1, "L'installation a echoue" + detail);
        }
    }
}
