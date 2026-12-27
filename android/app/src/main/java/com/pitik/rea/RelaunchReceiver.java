package com.pitik.rea;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

/**
 * Rouvre Pitikapp tout seul apres une mise a jour installee par l'application.
 * Android envoie MY_PACKAGE_REPLACED juste apres le remplacement de l'APK ; le drapeau
 * n'est pose que par la mise a jour integree, pour ne pas ouvrir l'application apres
 * une installation faite a la main.
 */
public class RelaunchReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || !Intent.ACTION_MY_PACKAGE_REPLACED.equals(intent.getAction())) return;
        SharedPreferences prefs = context.getSharedPreferences(MainActivity.PREFS_UPDATER, Context.MODE_PRIVATE);
        if (!prefs.getBoolean(MainActivity.KEY_APK_RELAUNCH, false)) return;
        prefs.edit().putBoolean(MainActivity.KEY_APK_RELAUNCH, false).commit();
        try {
            Intent launch = new Intent(context, MainActivity.class);
            launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK
                | Intent.FLAG_ACTIVITY_SINGLE_TOP
                | Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED);
            context.startActivity(launch);
        } catch (Exception ignored) {
        }
    }
}
