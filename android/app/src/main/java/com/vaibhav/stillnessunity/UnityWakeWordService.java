package com.vaibhav.stillnessunity;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.MediaPlayer;
import android.os.Build;
import android.os.IBinder;
import androidx.core.app.NotificationCompat;

/**
 * Lightweight native Foreground Service scaffold for optional "Unity" wake-word
 * listening when minimized or locked. Cleanly releases microphone focus whenever
 * MainActivity pauses it for Gemini Live handoff.
 */
public class UnityWakeWordService extends Service {
    public static final String ACTION_START = "com.vaibhav.stillnessunity.ACTION_START_WAKE";
    public static final String ACTION_PAUSE = "com.vaibhav.stillnessunity.ACTION_PAUSE_WAKE";
    public static final String ACTION_STOP = "com.vaibhav.stillnessunity.ACTION_STOP_WAKE";
    public static final String ACTION_WAKE_TRIGGERED = "com.vaibhav.stillnessunity.ACTION_WAKE_TRIGGERED";

    private static final String CHANNEL_ID = "unity-wake-service";
    private static final int NOTIFICATION_ID = 4101;
    private volatile boolean isPausedForLive = false;
    private long lastWakeLaunchMs = 0L;

    @Override
    public void onCreate() {
        super.onCreate();
        ensureChannel();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getAction() : ACTION_START;

        if (ACTION_STOP.equals(action)) {
            stopForeground(STOP_FOREGROUND_REMOVE);
            stopSelf();
            return START_NOT_STICKY;
        }

        if (ACTION_WAKE_TRIGGERED.equals(action)) {
            handleWakeTriggered();
            return START_STICKY;
        }

        if (ACTION_PAUSE.equals(action)) {
            // Cleanly release mic focus while Gemini Live HD owns the microphone.
            isPausedForLive = true;
            Notification pausedNote = buildNotification("Unity Live is active");
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (nm != null) nm.notify(NOTIFICATION_ID, pausedNote);
            return START_STICKY;
        }

        isPausedForLive = false;
        Notification activeNote = buildNotification("Listening softly for \"Unity\"");
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(
                NOTIFICATION_ID,
                activeNote,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
            );
        } else {
            startForeground(NOTIFICATION_ID, activeNote);
        }
        return START_STICKY;
    }

    public boolean isPausedForLive() {
        return isPausedForLive;
    }

    /**
     * Plays the bundled native ting_tong chime and brings MainActivity forward
     * (opening offline.html automatically if there is no internet). Debounced
     * so repeated triggers never loop or crash.
     */
    private void handleWakeTriggered() {
        long now = System.currentTimeMillis();
        if (now - lastWakeLaunchMs < 2500L) {
            return;
        }
        lastWakeLaunchMs = now;

        try {
            MediaPlayer mp = MediaPlayer.create(this, R.raw.ting_tong);
            if (mp != null) {
                mp.setOnCompletionListener(MediaPlayer::release);
                mp.setOnErrorListener((player, what, extra) -> {
                    player.release();
                    return true;
                });
                mp.start();
            }
        } catch (Exception ignored) {
            // Chime failure must never block waking the app.
        }

        try {
            Intent openIntent = new Intent(this, MainActivity.class);
            openIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            openIntent.putExtra("wake_triggered", true);
            startActivity(openIntent);
        } catch (Exception ignored) {
            // Safe no-op if platform blocks background activity start.
        }
    }

    private void ensureChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "Unity Wake-Word Service",
                NotificationManager.IMPORTANCE_LOW
            );
            channel.setDescription("Keeps optional \"Unity\" voice wake-up ready calmly in the background.");
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (nm != null) nm.createNotificationChannel(channel);
        }
    }

    private Notification buildNotification(String text) {
        Intent openIntent = new Intent(this, MainActivity.class);
        PendingIntent pi = PendingIntent.getActivity(
            this,
            0,
            openIntent,
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT
        );
        return new NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("Unity")
            .setContentText(text)
            .setSmallIcon(android.R.drawable.ic_btn_speak_now)
            .setContentIntent(pi)
            .setOngoing(true)
            .setSilent(true)
            .build();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
