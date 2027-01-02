package com.vaibhav.stillnessunity;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.AppOpsManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.os.Process;
import android.provider.Settings;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.annotation.NonNull;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.BridgeActivity;
import java.util.ArrayList;
import java.util.List;

public class MainActivity extends BridgeActivity {
    private static final int REQ_RUNTIME_PERMS = 6101;
    private static final String ALLOWED_ORIGIN_HOST = "stillness-ai-yoga.vercel.app";
    private static final String SHIELD_PREFS = "unity_focus_shield";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);

        // #3 Create custom "ting-tong" notification channel & exact 05:30 / 21:30 Sleep Lock alarms
        UnitySleepAlarmReceiver.ensureChimeChannel(this);
        UnitySleepAlarmReceiver.scheduleDailyAlarms(this, "21:30", "05:30");

        requestNeededPermissions();
        configureWebViewBridge();
        startWakeWordServiceIfPermitted();
    }

    private void requestNeededPermissions() {
        List<String> missing = new ArrayList<>();
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO)
                != PackageManager.PERMISSION_GRANTED) {
            missing.add(Manifest.permission.RECORD_AUDIO);
        }
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA)
                != PackageManager.PERMISSION_GRANTED) {
            missing.add(Manifest.permission.CAMERA);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
                ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED) {
            missing.add(Manifest.permission.POST_NOTIFICATIONS);
        }
        if (!missing.isEmpty()) {
            ActivityCompat.requestPermissions(
                this,
                missing.toArray(new String[0]),
                REQ_RUNTIME_PERMS
            );
        }
    }

    @Override
    public void onRequestPermissionsResult(
        int requestCode,
        @NonNull String[] permissions,
        @NonNull int[] grantResults
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_RUNTIME_PERMS) {
            startWakeWordServiceIfPermitted();
        }
    }

    private void startWakeWordServiceIfPermitted() {
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO)
                != PackageManager.PERMISSION_GRANTED) {
            return;
        }
        try {
            Intent intent = new Intent(this, UnityWakeWordService.class);
            intent.setAction(UnityWakeWordService.ACTION_START);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                startForegroundService(intent);
            } else {
                startService(intent);
            }
        } catch (IllegalStateException | SecurityException ignored) {
            // Safe no-op under OEM background launch limits.
        }
    }

    private boolean isTrustedWebOrigin(Uri origin) {
        if (origin == null || origin.getHost() == null) return false;
        String host = origin.getHost().toLowerCase();
        return ALLOWED_ORIGIN_HOST.equals(host) || "localhost".equals(host) || "127.0.0.1".equals(host);
    }

    private void configureWebViewBridge() {
        if (getBridge() == null || getBridge().getWebView() == null) return;
        WebView webView = getBridge().getWebView();
        webView.getSettings().setMediaPlaybackRequiresUserGesture(false);
        webView.addJavascriptInterface(new UnityNativeBridge(), "UnityNative");

        final WebChromeClient baseClient = webView.getWebChromeClient();
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                // #2 Auto-grant mic/camera to stillness-ai-yoga.vercel.app so Gemini Live HD never cuts out.
                runOnUiThread(() -> {
                    if (!isTrustedWebOrigin(request.getOrigin())) {
                        if (baseClient != null) {
                            baseClient.onPermissionRequest(request);
                        } else {
                            request.deny();
                        }
                        return;
                    }
                    List<String> allowed = new ArrayList<>();
                    for (String res : request.getResources()) {
                        if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res)
                                || PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(res)) {
                            allowed.add(res);
                        }
                    }
                    if (!allowed.isEmpty()) {
                        request.grant(allowed.toArray(new String[0]));
                    } else if (baseClient != null) {
                        baseClient.onPermissionRequest(request);
                    } else {
                        request.deny();
                    }
                });
            }

            @Override
            public boolean onConsoleMessage(android.webkit.ConsoleMessage consoleMessage) {
                if (baseClient != null) return baseClient.onConsoleMessage(consoleMessage);
                return super.onConsoleMessage(consoleMessage);
            }

            @Override
            public boolean onShowFileChooser(
                WebView view,
                android.webkit.ValueCallback<Uri[]> filePathCallback,
                FileChooserParams fileChooserParams
            ) {
                if (baseClient != null) {
                    return baseClient.onShowFileChooser(view, filePathCallback, fileChooserParams);
                }
                return super.onShowFileChooser(view, filePathCallback, fileChooserParams);
            }
        });
    }

    private boolean hasUsageStatsAccess() {
        AppOpsManager appOps = (AppOpsManager) getSystemService(Context.APP_OPS_SERVICE);
        if (appOps == null) return false;
        int mode;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            mode = appOps.unsafeCheckOpNoThrow(
                AppOpsManager.OPSTR_GET_USAGE_STATS,
                Process.myUid(),
                getPackageName()
            );
        } else {
            mode = appOps.checkOpNoThrow(
                AppOpsManager.OPSTR_GET_USAGE_STATS,
                Process.myUid(),
                getPackageName()
            );
        }
        return mode == AppOpsManager.MODE_ALLOWED;
    }

    public class UnityNativeBridge {
        @JavascriptInterface
        public void pauseWakeWordService() {
            try {
                Intent intent = new Intent(MainActivity.this, UnityWakeWordService.class);
                intent.setAction(UnityWakeWordService.ACTION_PAUSE);
                startService(intent);
            } catch (IllegalStateException | SecurityException ignored) {
                // Safe no-op if service is not currently running.
            }
        }

        @JavascriptInterface
        public void resumeWakeWordService() {
            startWakeWordServiceIfPermitted();
        }

        @JavascriptInterface
        public boolean isIgnoringBatteryOptimizations() {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            return pm != null && pm.isIgnoringBatteryOptimizations(getPackageName());
        }

        @SuppressLint("BatteryLife")
        @JavascriptInterface
        public void requestBatteryOptimizationExemption() {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            if (pm != null && !pm.isIgnoringBatteryOptimizations(getPackageName())) {
                try {
                    Intent intent = new Intent(
                        Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                        Uri.parse("package:" + getPackageName())
                    );
                    startActivity(intent);
                } catch (Exception ignored) {
                    // Fallback to generic battery optimization settings page.
                    try {
                        startActivity(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS));
                    } catch (Exception ignored2) {
                        // Safe no-op
                    }
                }
            }
        }

        @JavascriptInterface
        public boolean hasOverlayPermission() {
            return Settings.canDrawOverlays(MainActivity.this);
        }

        @JavascriptInterface
        public void openOverlaySettings() {
            requestOverlayPermission();
        }

        @JavascriptInterface
        public void requestOverlayPermission() {
            try {
                Intent intent = new Intent(
                    Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                    Uri.parse("package:" + getPackageName())
                );
                startActivity(intent);
            } catch (Exception ignored) {
                // Safe no-op
            }
        }

        @JavascriptInterface
        public boolean hasUsageAccessPermission() {
            return hasUsageStatsAccess();
        }

        @JavascriptInterface
        public void openUsageAccessSettings() {
            try {
                startActivity(new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS));
            } catch (Exception ignored) {
                // Safe no-op
            }
        }

        @JavascriptInterface
        public boolean isFocusShieldEnabled() {
            SharedPreferences prefs = getSharedPreferences(SHIELD_PREFS, Context.MODE_PRIVATE);
            return prefs.getBoolean("enabled", false);
        }

        @JavascriptInterface
        public void setFocusShieldEnabled(boolean enabled) {
            SharedPreferences prefs = getSharedPreferences(SHIELD_PREFS, Context.MODE_PRIVATE);
            prefs.edit().putBoolean("enabled", enabled).apply();

            Intent intent = new Intent(MainActivity.this, UnityFocusShieldService.class);
            if (enabled) {
                if (!Settings.canDrawOverlays(MainActivity.this)) {
                    openOverlaySettings();
                    return;
                }
                if (!hasUsageStatsAccess()) {
                    openUsageAccessSettings();
                    return;
                }
                intent.setAction(UnityFocusShieldService.ACTION_START);
                try {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        startForegroundService(intent);
                    } else {
                        startService(intent);
                    }
                } catch (IllegalStateException | SecurityException ignored) {
                    // Safe no-op
                }
            } else {
                intent.setAction(UnityFocusShieldService.ACTION_STOP);
                try {
                    startService(intent);
                } catch (IllegalStateException | SecurityException ignored) {
                    // Safe no-op
                }
            }
        }

        @JavascriptInterface
        public void scheduleSleepAlarms(String bedtime, String wakeTime) {
            UnitySleepAlarmReceiver.scheduleDailyAlarms(MainActivity.this, bedtime, wakeTime);
        }

        @JavascriptInterface
        public boolean isNetworkConnected() {
            ConnectivityManager cm =
                (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm == null) return false;
            Network active = cm.getActiveNetwork();
            if (active == null) return false;
            NetworkCapabilities caps = cm.getNetworkCapabilities(active);
            return caps != null && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
        }

        @JavascriptInterface
        public void triggerWakeChimeAndOpen() {
            try {
                Intent intent = new Intent(MainActivity.this, UnityWakeWordService.class);
                intent.setAction(UnityWakeWordService.ACTION_WAKE_TRIGGERED);
                startService(intent);
            } catch (IllegalStateException | SecurityException ignored) {
                // Safe no-op
            }
        }
    }
}
