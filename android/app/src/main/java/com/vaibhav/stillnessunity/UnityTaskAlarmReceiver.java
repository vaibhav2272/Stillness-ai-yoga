package com.vaibhav.stillnessunity;

import android.app.AlarmManager;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import java.util.Calendar;
import java.util.Map;
import java.util.TimeZone;
import org.json.JSONObject;

/**
 * Fires exact on-the-minute IST (Asia/Kolkata) reminders and tasks via
 * AlarmManager.setExactAndAllowWhileIdle even in Doze/locked mode and offline.
 * Persists scheduled items in SharedPreferences so UnityBootReceiver restores
 * every reminder automatically after a phone restart.
 */
public class UnityTaskAlarmReceiver extends BroadcastReceiver {
    public static final String PREFS = "unity_task_alarms";
    public static final String EXTRA_ID = "reminder_id";
    public static final String EXTRA_TITLE = "reminder_title";
    public static final String EXTRA_HHMM = "reminder_hhmm";
    public static final String EXTRA_IMPORTANT = "reminder_important";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null) return;
        int id = intent.getIntExtra(EXTRA_ID, 7100);
        String title = intent.getStringExtra(EXTRA_TITLE);
        if (title == null || title.trim().isEmpty()) title = "Task reminder";
        boolean isImportant = intent.getBooleanExtra(EXTRA_IMPORTANT, false);

        UnitySleepAlarmReceiver.ensureNotificationChannels(context);

        if (isImportant) {
            UnityCheckInActionReceiver.postImportantCheckIn(
                context,
                id,
                "Unity — " + title,
                title + " ka time ho gaya — Done / Delay 15m / Skip?",
                title.toLowerCase().contains("college")
            );
            return;
        }

        // Heads-up notification on unity-chime with Done / Delay 15m / Skip actions.
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        Intent openIntent = new Intent(context, MainActivity.class);
        openIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent contentPi = PendingIntent.getActivity(
            context,
            id,
            openIntent,
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT
        );

        NotificationCompat.Builder builder = new NotificationCompat.Builder(
            context,
            UnitySleepAlarmReceiver.CHIME_CHANNEL_ID
        )
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle("Unity — " + title)
            .setContentText("Exact IST reminder for " + title)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setAutoCancel(true)
            .setContentIntent(contentPi)
            .addAction(
                0,
                "Done",
                buildActionPi(context, UnityCheckInActionReceiver.ACTION_GOING, id, title, 1)
            )
            .addAction(
                0,
                "Delay 15m",
                buildActionPi(context, UnityCheckInActionReceiver.ACTION_DELAY, id, title, 2)
            )
            .addAction(
                0,
                "Skip",
                buildActionPi(context, UnityCheckInActionReceiver.ACTION_SKIP, id, title, 3)
            );

        nm.notify(id, builder.build());

        // Remove one-shot reminder after firing so reboot doesn't replay stale alarms.
        cancelReminder(context, id);
    }

    private static PendingIntent buildActionPi(
        Context context,
        String action,
        int notifId,
        String title,
        int offset
    ) {
        Intent i = new Intent(context, UnityCheckInActionReceiver.class);
        i.setAction(action);
        i.putExtra(UnityCheckInActionReceiver.EXTRA_TITLE, title);
        i.putExtra(UnityCheckInActionReceiver.EXTRA_NOTIFICATION_ID, notifId);
        i.putExtra(UnityCheckInActionReceiver.EXTRA_IS_COLLEGE, title.toLowerCase().contains("college"));
        return PendingIntent.getBroadcast(
            context,
            notifId * 10 + offset,
            i,
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT
        );
    }

    public static void scheduleReminder(
        Context context,
        int id,
        String title,
        String hhmm,
        boolean isImportant
    ) {
        if (hhmm == null || !hhmm.matches("^\\d{1,2}:\\d{2}$")) return;
        String safeTitle = (title != null && !title.trim().isEmpty()) ? title.trim() : "Task";

        // Persist in SharedPreferences so UnityBootReceiver reschedules after restart.
        try {
            JSONObject obj = new JSONObject();
            obj.put("id", id);
            obj.put("title", safeTitle);
            obj.put("hhmm", hhmm);
            obj.put("isImportant", isImportant);
            context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .edit()
                .putString("r_" + id, obj.toString())
                .apply();
        } catch (Exception ignored) {
            // Non-fatal
        }

        scheduleAlarmInternal(context, id, safeTitle, hhmm, isImportant);
    }

    private static void scheduleAlarmInternal(
        Context context,
        int id,
        String title,
        String hhmm,
        boolean isImportant
    ) {
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;

        String[] parts = hhmm.split(":");
        int hour = Integer.parseInt(parts[0]);
        int minute = Integer.parseInt(parts[1]);

        TimeZone ist = TimeZone.getTimeZone(UnitySleepAlarmReceiver.IST_TIMEZONE_ID);
        Calendar cal = Calendar.getInstance(ist);
        cal.set(Calendar.HOUR_OF_DAY, Math.max(0, Math.min(23, hour)));
        cal.set(Calendar.MINUTE, Math.max(0, Math.min(59, minute)));
        cal.set(Calendar.SECOND, 0);
        cal.set(Calendar.MILLISECOND, 0);
        if (cal.getTimeInMillis() <= System.currentTimeMillis() + 3000L) {
            cal.add(Calendar.DAY_OF_YEAR, 1);
        }

        Intent intent = new Intent(context, UnityTaskAlarmReceiver.class);
        intent.putExtra(EXTRA_ID, id);
        intent.putExtra(EXTRA_TITLE, title);
        intent.putExtra(EXTRA_HHMM, hhmm);
        intent.putExtra(EXTRA_IMPORTANT, isImportant);

        PendingIntent pi = PendingIntent.getBroadcast(
            context,
            id,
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

    public static void cancelReminder(Context context, int id) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit()
            .remove("r_" + id)
            .apply();

        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        Intent intent = new Intent(context, UnityTaskAlarmReceiver.class);
        PendingIntent pi = PendingIntent.getBroadcast(
            context,
            id,
            intent,
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_NO_CREATE
        );
        if (pi != null) {
            am.cancel(pi);
            pi.cancel();
        }
    }

    public static void rescheduleAllSavedReminders(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        Map<String, ?> all = prefs.getAll();
        for (Map.Entry<String, ?> entry : all.entrySet()) {
            if (!(entry.getValue() instanceof String)) continue;
            try {
                JSONObject obj = new JSONObject((String) entry.getValue());
                int id = obj.getInt("id");
                String title = obj.getString("title");
                String hhmm = obj.getString("hhmm");
                boolean isImportant = obj.optBoolean("isImportant", false);
                scheduleAlarmInternal(context, id, title, hhmm, isImportant);
            } catch (Exception ignored) {
                // Skip malformed entry
            }
        }
    }
}
