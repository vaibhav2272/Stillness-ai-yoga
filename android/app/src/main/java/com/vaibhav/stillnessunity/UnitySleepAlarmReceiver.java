package com.vaibhav.stillnessunity;

import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import java.util.Calendar;

/**
 * Fires daily Sleep Lock bedtime (21:30) and morning wake (05:30) alarms
 * with the custom "ting-tong" chime even when the screen is locked.
 */
public class UnitySleepAlarmReceiver extends BroadcastReceiver {
    public static final String CHIME_CHANNEL_ID = "unity-chime";
    public static final String EXTRA_KIND = "alarm_kind";
    public static final String KIND_BEDTIME = "bedtime";
    public static final String KIND_WAKE = "wake";

    private static final String PREFS = "unity_sleep_alarms";
    private static final int REQ_BEDTIME = 5101;
    private static final int REQ_WAKE = 5102;

    @Override
    public void onReceive(Context context, Intent intent) {
        String kind = intent != null ? intent.getStringExtra(EXTRA_KIND) : KIND_BEDTIME;
        ensureChimeChannel(context);

        boolean isWake = KIND_WAKE.equals(kind);
        String title = isWake ? "Unity — Good Morning (05:30)" : "Unity — 8h Sleep Lock";
        String body = isWake
            ? "Fresh day ready hai sir — aaj ka plan set karein?"
            : "Strict 8-hour Sleep Lock time. Screen off aur restful sleep.";

        Intent openIntent = new Intent(context, MainActivity.class);
        PendingIntent contentPi = PendingIntent.getActivity(
            context,
            isWake ? REQ_WAKE : REQ_BEDTIME,
            openIntent,
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT
        );

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHIME_CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle(title)
            .setContentText(body)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setAutoCancel(true)
            .setContentIntent(contentPi);

        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) {
            nm.notify(isWake ? REQ_WAKE : REQ_BEDTIME, builder.build());
        }

        // Reschedule for the next day automatically.
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String bedtime = prefs.getString("bedtime", "21:30");
        String wakeTime = prefs.getString("wakeTime", "05:30");
        scheduleDailyAlarms(context, bedtime, wakeTime);
    }

    public static void ensureChimeChannel(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        NotificationChannel channel = new NotificationChannel(
            CHIME_CHANNEL_ID,
            "Unity Task Chime",
            NotificationManager.IMPORTANCE_HIGH
        );
        channel.setDescription("Pleasant ting-tong reminders for tasks and strict 8h Sleep Lock.");
        channel.enableVibration(true);

        Uri soundUri = Uri.parse(
            ContentResolver.SCHEME_ANDROID_RESOURCE + "://" + context.getPackageName() + "/raw/ting_tong"
        );
        AudioAttributes attrs = new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_NOTIFICATION)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build();
        channel.setSound(soundUri, attrs);

        nm.createNotificationChannel(channel);
    }

    public static void scheduleDailyAlarms(Context context, String bedtime, String wakeTime) {
        String safeBed = (bedtime != null && bedtime.matches("^\\d{1,2}:\\d{2}$")) ? bedtime : "21:30";
        String safeWake = (wakeTime != null && wakeTime.matches("^\\d{1,2}:\\d{2}$")) ? wakeTime : "05:30";

        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        prefs.edit().putString("bedtime", safeBed).putString("wakeTime", safeWake).apply();

        scheduleOne(context, REQ_BEDTIME, KIND_BEDTIME, safeBed);
        scheduleOne(context, REQ_WAKE, KIND_WAKE, safeWake);
    }

    private static void scheduleOne(Context context, int requestCode, String kind, String hhmm) {
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;

        String[] parts = hhmm.split(":");
        int hour = Integer.parseInt(parts[0]);
        int minute = Integer.parseInt(parts[1]);

        Calendar cal = Calendar.getInstance();
        cal.set(Calendar.HOUR_OF_DAY, Math.max(0, Math.min(23, hour)));
        cal.set(Calendar.MINUTE, Math.max(0, Math.min(59, minute)));
        cal.set(Calendar.SECOND, 0);
        cal.set(Calendar.MILLISECOND, 0);
        if (cal.getTimeInMillis() <= System.currentTimeMillis() + 5000L) {
            cal.add(Calendar.DAY_OF_YEAR, 1);
        }

        Intent intent = new Intent(context, UnitySleepAlarmReceiver.class);
        intent.putExtra(EXTRA_KIND, kind);
        PendingIntent pi = PendingIntent.getBroadcast(
            context,
            requestCode,
            intent,
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT
        );

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !am.canScheduleExactAlarms()) {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, cal.getTimeInMillis(), pi);
            } else {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, cal.getTimeInMillis(), pi);
            }
        } catch (SecurityException ex) {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, cal.getTimeInMillis(), pi);
        }
    }
}
