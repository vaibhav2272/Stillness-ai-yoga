package com.vaibhav.stillnessunity;

import android.app.AlarmManager;
import android.app.Notification;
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
import java.util.TimeZone;

/**
 * Creates both high-importance heads-up channels ("unity-chime" and
 * "unity-important", VISIBILITY_PUBLIC + vibration + R.raw.ting_tong) and
 * fires daily Sleep Lock bedtime (21:30) and morning wake (05:30) alarms
 * even when the screen is locked or offline.
 */
public class UnitySleepAlarmReceiver extends BroadcastReceiver {
    public static final String CHIME_CHANNEL_ID = "unity-chime";
    public static final String IMPORTANT_CHANNEL_ID = "unity-important";
    public static final String IST_TIMEZONE_ID = "Asia/Kolkata";
    public static final String EXTRA_KIND = "alarm_kind";
    public static final String KIND_BEDTIME = "bedtime";
    public static final String KIND_WAKE = "wake";

    private static final String PREFS = "unity_sleep_alarms";
    private static final int REQ_BEDTIME = 5101;
    private static final int REQ_WAKE = 5102;

    @Override
    public void onReceive(Context context, Intent intent) {
        String kind = intent != null ? intent.getStringExtra(EXTRA_KIND) : KIND_BEDTIME;
        ensureNotificationChannels(context);

        boolean isWake = KIND_WAKE.equals(kind);
        String title = isWake ? "Unity — Good Morning (05:30)" : "Unity — 8h Sleep Lock";
        String body = isWake
            ? "Fresh day ready hai sir — aaj ka plan set karein?"
            : "Strict 8-hour Sleep Lock time. Screen off aur restful sleep.";

        Intent openIntent = new Intent(context, MainActivity.class);
        openIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        if (isWake) {
            openIntent.putExtra("autoStartVoice", true);
        }
        PendingIntent contentPi = PendingIntent.getActivity(
            context,
            isWake ? REQ_WAKE : REQ_BEDTIME,
            openIntent,
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT
        );

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, IMPORTANT_CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle(title)
            .setContentText(body)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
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
        ensureNotificationChannels(context);
    }

    public static void ensureNotificationChannels(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        Uri soundUri = Uri.parse(
            ContentResolver.SCHEME_ANDROID_RESOURCE + "://" + context.getPackageName() + "/raw/ting_tong"
        );
        AudioAttributes attrs = new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_NOTIFICATION)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build();
        long[] vibPattern = new long[]{0, 220, 120, 220};

        // 1) Normal task heads-up chime channel
        NotificationChannel chime = new NotificationChannel(
            CHIME_CHANNEL_ID,
            "Unity Task Chime",
            NotificationManager.IMPORTANCE_HIGH
        );
        chime.setDescription("Clean ting-tong heads-up reminders for everyday tasks.");
        chime.enableVibration(true);
        chime.setVibrationPattern(vibPattern);
        chime.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        chime.setSound(soundUri, attrs);
        nm.createNotificationChannel(chime);

        // 2) Important task check-in channel (College, exams, Sleep Lock)
        NotificationChannel important = new NotificationChannel(
            IMPORTANT_CHANNEL_ID,
            "Unity Important Check-Ins",
            NotificationManager.IMPORTANCE_HIGH
        );
        important.setDescription("Persistent heads-up check-ins for College, exams, and 8h Sleep Lock.");
        important.enableVibration(true);
        important.setVibrationPattern(new long[]{0, 300, 140, 300, 140, 250});
        important.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        important.setSound(soundUri, attrs);
        nm.createNotificationChannel(important);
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

        // Explicitly lock daily 05:30 wake & 21:30 Sleep Lock alarms to India / Nagpur (IST).
        TimeZone ist = TimeZone.getTimeZone(IST_TIMEZONE_ID);
        Calendar cal = Calendar.getInstance(ist);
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
