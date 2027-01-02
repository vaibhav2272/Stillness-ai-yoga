package com.vaibhav.stillnessunity;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.app.usage.UsageStats;
import android.app.usage.UsageStatsManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.provider.Settings;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import androidx.core.app.NotificationCompat;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.SortedMap;
import java.util.TreeMap;

/**
 * Optional Focus Shield overlay service (off by default until user enables it).
 * Uses SYSTEM_ALERT_WINDOW + UsageStatsManager to show a calm dark reminder
 * overlay when Instagram, YouTube, Reels, Shorts, or X/Twitter is opened.
 */
public class UnityFocusShieldService extends Service {
    public static final String ACTION_START = "com.vaibhav.stillnessunity.ACTION_START_SHIELD";
    public static final String ACTION_STOP = "com.vaibhav.stillnessunity.ACTION_STOP_SHIELD";

    private static final String CHANNEL_ID = "unity-focus-shield";
    private static final int NOTIFICATION_ID = 4202;
    private static final long POLL_INTERVAL_MS = 1800L;

    private static final Set<String> DISTRACTING_PACKAGES = new HashSet<>(Arrays.asList(
        "com.instagram.android",
        "com.google.android.youtube",
        "com.twitter.android",
        "com.twitter.android.lite",
        "com.zhiliaoapp.musically",
        "com.ss.android.ugc.trill"
    ));

    private final Handler handler = new Handler(Looper.getMainLooper());
    private WindowManager windowManager;
    private View overlayView;
    private long snoozeUntilMs = 0L;
    private boolean running = false;

    private final Runnable pollTask = new Runnable() {
        @Override
        public void run() {
            if (!running) return;
            checkForegroundApp();
            handler.postDelayed(this, POLL_INTERVAL_MS);
        }
    };

    @Override
    public void onCreate() {
        super.onCreate();
        windowManager = (WindowManager) getSystemService(Context.WINDOW_SERVICE);
        ensureChannel();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getAction() : ACTION_START;

        if (ACTION_STOP.equals(action)) {
            stopShield();
            stopForeground(STOP_FOREGROUND_REMOVE);
            stopSelf();
            return START_NOT_STICKY;
        }

        if (!Settings.canDrawOverlays(this)) {
            stopSelf();
            return START_NOT_STICKY;
        }

        Notification note = buildNotification();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(NOTIFICATION_ID, note, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
        } else {
            startForeground(NOTIFICATION_ID, note);
        }

        if (!running) {
            running = true;
            handler.post(pollTask);
        }
        return START_STICKY;
    }

    private void checkForegroundApp() {
        if (System.currentTimeMillis() < snoozeUntilMs) {
            removeOverlay();
            return;
        }
        if (!Settings.canDrawOverlays(this)) {
            removeOverlay();
            return;
        }

        String fgPackage = getForegroundPackage();
        if (fgPackage != null && DISTRACTING_PACKAGES.contains(fgPackage)) {
            showOverlay(friendlyName(fgPackage));
        } else {
            removeOverlay();
        }
    }

    private String getForegroundPackage() {
        UsageStatsManager usm = (UsageStatsManager) getSystemService(Context.USAGE_STATS_SERVICE);
        if (usm == null) return null;
        long now = System.currentTimeMillis();
        List<UsageStats> stats = usm.queryUsageStats(UsageStatsManager.INTERVAL_DAILY, now - 10_000L, now);
        if (stats == null || stats.isEmpty()) return null;

        SortedMap<Long, UsageStats> sorted = new TreeMap<>();
        for (UsageStats us : stats) {
            sorted.put(us.getLastTimeUsed(), us);
        }
        if (sorted.isEmpty()) return null;
        return sorted.get(sorted.lastKey()).getPackageName();
    }

    private String friendlyName(String pkg) {
        if (pkg.contains("instagram")) return "Instagram / Reels";
        if (pkg.contains("youtube")) return "YouTube / Shorts";
        if (pkg.contains("twitter")) return "X / Twitter";
        return "this app";
    }

    private void showOverlay(String appLabel) {
        if (overlayView != null || windowManager == null) return;

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER);
        root.setPadding(64, 64, 64, 64);
        root.setBackgroundColor(Color.parseColor("#E80C1220"));

        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setGravity(Gravity.CENTER);
        card.setPadding(56, 56, 56, 56);
        GradientDrawable cardBg = new GradientDrawable();
        cardBg.setColor(Color.parseColor("#131C30"));
        cardBg.setCornerRadius(48f);
        cardBg.setStroke(2, Color.parseColor("#4D5EEAD4"));
        card.setBackground(cardBg);

        TextView title = new TextView(this);
        title.setText("Unity — Quiet Pause");
        title.setTextColor(Color.parseColor("#CCFBF1"));
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 20);
        title.setGravity(Gravity.CENTER);

        TextView body = new TextView(this);
        body.setText("You opened " + appLabel + " during a focus block.\nTake one slow breath — return to your plan?");
        body.setTextColor(Color.parseColor("#CBD5E1"));
        body.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        body.setGravity(Gravity.CENTER);
        body.setPadding(0, 24, 0, 40);

        Button returnBtn = new Button(this);
        returnBtn.setText("Return to Unity");
        returnBtn.setTextColor(Color.WHITE);
        GradientDrawable retBg = new GradientDrawable();
        retBg.setColor(Color.parseColor("#5F7D6C"));
        retBg.setCornerRadius(32f);
        returnBtn.setBackground(retBg);
        returnBtn.setOnClickListener(v -> {
            removeOverlay();
            Intent open = new Intent(this, MainActivity.class);
            open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            startActivity(open);
        });

        Button snoozeBtn = new Button(this);
        snoozeBtn.setText("Dismiss for 5 min");
        snoozeBtn.setTextColor(Color.parseColor("#94A3B8"));
        snoozeBtn.setBackgroundColor(Color.TRANSPARENT);
        snoozeBtn.setOnClickListener(v -> {
            snoozeUntilMs = System.currentTimeMillis() + 5 * 60 * 1000L;
            removeOverlay();
        });

        card.addView(title);
        card.addView(body);
        card.addView(returnBtn);
        card.addView(snoozeBtn);
        root.addView(card);

        int layoutFlag = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
            : WindowManager.LayoutParams.TYPE_PHONE;

        WindowManager.LayoutParams params = new WindowManager.LayoutParams(
            WindowManager.LayoutParams.MATCH_PARENT,
            WindowManager.LayoutParams.MATCH_PARENT,
            layoutFlag,
            WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
            PixelFormat.TRANSLUCENT
        );

        try {
            windowManager.addView(root, params);
            overlayView = root;
        } catch (Exception ignored) {
            overlayView = null;
        }
    }

    private void removeOverlay() {
        if (overlayView != null && windowManager != null) {
            try {
                windowManager.removeView(overlayView);
            } catch (Exception ignored) {
                // Already detached
            }
            overlayView = null;
        }
    }

    private void stopShield() {
        running = false;
        handler.removeCallbacks(pollTask);
        removeOverlay();
    }

    private void ensureChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "Unity Focus Shield",
                NotificationManager.IMPORTANCE_LOW
            );
            channel.setDescription("Optional gentle overlay reminder during study blocks.");
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (nm != null) nm.createNotificationChannel(channel);
        }
    }

    private Notification buildNotification() {
        Intent open = new Intent(this, MainActivity.class);
        PendingIntent pi = PendingIntent.getActivity(
            this,
            0,
            open,
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT
        );
        return new NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("Unity Focus Shield")
            .setContentText("Gentle distraction reminder enabled")
            .setSmallIcon(android.R.drawable.ic_lock_idle_lock)
            .setContentIntent(pi)
            .setOngoing(true)
            .setSilent(true)
            .build();
    }

    @Override
    public void onDestroy() {
        stopShield();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
