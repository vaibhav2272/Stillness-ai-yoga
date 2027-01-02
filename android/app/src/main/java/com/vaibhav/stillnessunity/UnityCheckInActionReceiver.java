package com.vaibhav.stillnessunity;

import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import androidx.core.app.NotificationCompat;
import org.json.JSONObject;

/**
 * Handles inline action buttons ("Going / Starting", "Delay 15m", "Skip") on
 * ongoing important-task notifications on the unity-important channel.
 * Stores the outcome in SharedPreferences so MainActivity/WebView immediately
 * records it into dailyHistory and clears the ~3-minute repeat loop.
 */
public class UnityCheckInActionReceiver extends BroadcastReceiver {
    public static final String ACTION_GOING = "com.vaibhav.stillnessunity.CHECKIN_GOING";
    public static final String ACTION_DELAY = "com.vaibhav.stillnessunity.CHECKIN_DELAY_15";
    public static final String ACTION_SKIP = "com.vaibhav.stillnessunity.CHECKIN_SKIP";

    public static final String EXTRA_TITLE = "task_title";
    public static final String EXTRA_NOTIFICATION_ID = "notification_id";
    public static final String EXTRA_IS_COLLEGE = "is_college";

    public static final String PREFS = "unity_pending_checkin";
    public static final String KEY_PENDING_JSON = "pending_action_json";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || intent.getAction() == null) return;
        String action = intent.getAction();
        String title = intent.getStringExtra(EXTRA_TITLE);
        if (title == null || title.trim().isEmpty()) title = "Task";
        int notifId = intent.getIntExtra(EXTRA_NOTIFICATION_ID, 6201);
        boolean isCollege = intent.getBooleanExtra(EXTRA_IS_COLLEGE, false);

        String outcome = "going";
        int delayMinutes = 0;
        if (ACTION_DELAY.equals(action)) {
            outcome = "delayed";
            delayMinutes = 15;
        } else if (ACTION_SKIP.equals(action)) {
            outcome = "skipped";
        }

        // Dismiss the ongoing notification immediately.
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) {
            nm.cancel(notifId);
        }

        // Persist action for WebView JS bridge (works even if app was closed).
        try {
            JSONObject obj = new JSONObject();
            obj.put("title", title);
            obj.put("outcome", outcome);
            obj.put("delayMinutes", delayMinutes);
            obj.put("isCollege", isCollege);
            obj.put("timestamp", System.currentTimeMillis());

            SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            prefs.edit().putString(KEY_PENDING_JSON, obj.toString()).apply();
        } catch (Exception ignored) {
            // Non-fatal
        }

        // Notify live MainActivity if active so JS updates dailyHistory immediately.
        Intent notifyIntent = new Intent(MainActivity.ACTION_CHECKIN_RESPONDED);
        notifyIntent.setPackage(context.getPackageName());
        context.sendBroadcast(notifyIntent);
    }

    /**
     * Posts a persistent ongoing heads-up notification with 3 inline action buttons
     * on the high-importance unity-important channel.
     */
    public static void postImportantCheckIn(
        Context context,
        int notificationId,
        String title,
        String body,
        boolean isCollege
    ) {
        UnitySleepAlarmReceiver.ensureNotificationChannels(context);
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        Intent openIntent = new Intent(context, MainActivity.class);
        openIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent contentPi = PendingIntent.getActivity(
            context,
            notificationId,
            openIntent,
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT
        );

        NotificationCompat.Builder builder = new NotificationCompat.Builder(
            context,
            UnitySleepAlarmReceiver.IMPORTANT_CHANNEL_ID
        )
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle(title)
            .setContentText(body)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOngoing(true)
            .setAutoCancel(false)
            .setContentIntent(contentPi)
            .addAction(
                0,
                "Going / Starting",
                buildActionPendingIntent(context, ACTION_GOING, notificationId, title, isCollege, 1)
            )
            .addAction(
                0,
                "Delay 15m",
                buildActionPendingIntent(context, ACTION_DELAY, notificationId, title, isCollege, 2)
            )
            .addAction(
                0,
                "Skip",
                buildActionPendingIntent(context, ACTION_SKIP, notificationId, title, isCollege, 3)
            );

        nm.notify(notificationId, builder.build());
    }

    private static PendingIntent buildActionPendingIntent(
        Context context,
        String action,
        int notifId,
        String title,
        boolean isCollege,
        int offset
    ) {
        Intent i = new Intent(context, UnityCheckInActionReceiver.class);
        i.setAction(action);
        i.putExtra(EXTRA_TITLE, title);
        i.putExtra(EXTRA_NOTIFICATION_ID, notifId);
        i.putExtra(EXTRA_IS_COLLEGE, isCollege);
        return PendingIntent.getBroadcast(
            context,
            notifId * 10 + offset,
            i,
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT
        );
    }
}
