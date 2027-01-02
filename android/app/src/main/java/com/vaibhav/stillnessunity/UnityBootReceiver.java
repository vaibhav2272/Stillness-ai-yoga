package com.vaibhav.stillnessunity;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

/**
 * Restores daily Sleep Lock alarms (21:30 bedtime & 05:30 wake) after device reboot.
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
        UnitySleepAlarmReceiver.scheduleDailyAlarms(context, bedtime, wakeTime);
    }
}
