package com.vaibhav.stillnessunity;

import android.Manifest;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.ContextCompat;
import java.util.Calendar;
import java.util.TimeZone;

/**
 * Restores daily Sleep Lock alarms (21:30 & 05:30), optional Vosk wake-word
 * service, and optional Focus Shield overlay service after device reboot.
 */
public class UnityBootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || !Intent.ACTION_BOOT_COMPLETED.equals(intent.getAction())) {
            return;
        }
        SharedPreferences prefs = context.getSharedPreferences("unity_sleep_alarms", Context.MODE_PRIVATE);
        String bedtime = prefs.getString("bedtime", "21:30");
        String wakeTime = prefs.getString("wakeTime", "05:30");
        // Explicitly anchor reboot alarm restoration to India / Nagpur (Asia/Kolkata, IST).
        Calendar.getInstance(TimeZone.getTimeZone(UnitySleepAlarmReceiver.IST_TIMEZONE_ID));
        UnitySleepAlarmReceiver.scheduleDailyAlarms(context, bedtime, wakeTime);
        UnityTaskAlarmReceiver.rescheduleAllSavedReminders(context);

        if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO)
                == PackageManager.PERMISSION_GRANTED) {
            try {
                Intent wakeIntent = new Intent(context, UnityWakeWordService.class);
                wakeIntent.setAction(UnityWakeWordService.ACTION_START);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    context.startForegroundService(wakeIntent);
                } else {
                    context.startService(wakeIntent);
                }
            } catch (IllegalStateException | SecurityException ignored) {
                // Safe no-op under OEM background restrictions.
            }
        }

        SharedPreferences shieldPrefs = context.getSharedPreferences("unity_focus_shield", Context.MODE_PRIVATE);
        if (shieldPrefs.getBoolean("enabled", false) && Settings.canDrawOverlays(context)) {
            try {
                Intent shieldIntent = new Intent(context, UnityFocusShieldService.class);
                shieldIntent.setAction(UnityFocusShieldService.ACTION_START);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    context.startForegroundService(shieldIntent);
                } else {
                    context.startService(shieldIntent);
                }
            } catch (IllegalStateException | SecurityException ignored) {
                // Safe no-op
            }
        }
    }
}
