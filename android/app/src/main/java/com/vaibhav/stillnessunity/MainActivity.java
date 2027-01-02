package com.vaibhav.stillnessunity;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.AppOpsManager;
import android.content.BroadcastReceiver;
import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.PowerManager;
import android.os.Process;
import android.provider.MediaStore;
import android.provider.Settings;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.annotation.NonNull;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.BridgeActivity;
import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.List;
import java.util.TimeZone;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    public static final String ACTION_CHECKIN_RESPONDED =
        "com.vaibhav.stillnessunity.ACTION_CHECKIN_RESPONDED";

    private static final int REQ_RUNTIME_PERMS = 6101;
    private static final int REQ_PICK_BACKUP = 6102;
    private static final String ALLOWED_ORIGIN_HOST = "stillness-ai-yoga.vercel.app";
    private static final String SHIELD_PREFS = "unity_focus_shield";
    private static final String BACKUP_RELATIVE_PATH = "Documents/UnityBackup";
    private static final String BACKUP_FILE_NAME = "unity_backup.json";

    private volatile boolean pendingAutoStartVoice = false;
    private BroadcastReceiver checkInReceiver;

    @SuppressWarnings("deprecation")
    private void configureLockScreenWake() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        } else {
            getWindow().addFlags(
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED |
                WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
            );
        }
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        configureLockScreenWake();
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);

        // #3 Create both high-importance heads-up channels ("unity-chime" & "unity-important")
        // and schedule daily 05:30 IST / 21:30 IST Sleep Lock alarms locked to Asia/Kolkata.
        UnitySleepAlarmReceiver.ensureNotificationChannels(this);
        Calendar.getInstance(TimeZone.getTimeZone(UnitySleepAlarmReceiver.IST_TIMEZONE_ID));
        UnitySleepAlarmReceiver.scheduleDailyAlarms(this, "21:30", "05:30");

        captureAutoStartIntent(getIntent());
        requestNeededPermissions();
        configureWebViewBridge();
        registerCheckInReceiver();
        startWakeWordServiceIfPermitted();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (captureAutoStartIntent(intent)) {
            dispatchJsEvent("unity:auto-start-voice");
        }
    }

    private boolean captureAutoStartIntent(Intent intent) {
        if (intent != null && intent.getBooleanExtra(UnityWakeWordService.EXTRA_AUTO_START_VOICE, false)) {
            intent.removeExtra(UnityWakeWordService.EXTRA_AUTO_START_VOICE);
            pendingAutoStartVoice = true;
            return true;
        }
        return false;
    }

    private void dispatchJsEvent(String eventName) {
        if (getBridge() == null || getBridge().getWebView() == null) return;
        final WebView webView = getBridge().getWebView();
        runOnUiThread(() ->
            webView.evaluateJavascript(
                "window.dispatchEvent(new CustomEvent('" + eventName + "'));",
                null
            )
        );
    }

    private void registerCheckInReceiver() {
        checkInReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                dispatchJsEvent("unity:checkin-action");
            }
        };
        IntentFilter filter = new IntentFilter(ACTION_CHECKIN_RESPONDED);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(checkInReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
        } else {
            registerReceiver(checkInReceiver, filter);
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_PICK_BACKUP && resultCode == RESULT_OK && data != null && data.getData() != null) {
            String json = readTextFromUri(data.getData());
            if (json != null && !json.trim().isEmpty()) {
                dispatchJsEventWithDetail("unity:backup-restored", json);
            }
        }
    }

    private void dispatchJsEventWithDetail(String eventName, String detailValue) {
        if (getBridge() == null || getBridge().getWebView() == null) return;
        final WebView webView = getBridge().getWebView();
        final String quoted = JSONObject.quote(detailValue);
        runOnUiThread(() ->
            webView.evaluateJavascript(
                "window.dispatchEvent(new CustomEvent('" + eventName + "', { detail: " + quoted + " }));",
                null
            )
        );
    }

    private String readTextFromUri(Uri uri) {
        try (InputStream is = getContentResolver().openInputStream(uri)) {
            if (is == null) return "";
            BufferedReader br = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder();
            String line;
            while ((line = br.readLine()) != null) {
                sb.append(line).append('\n');
            }
            return sb.toString();
        } catch (Exception ignored) {
            return "";
        }
    }

    private boolean writeSharedBackup(String json) {
        if (json == null || json.isEmpty()) return false;
        byte[] bytes = json.getBytes(StandardCharsets.UTF_8);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ContentResolver cr = getContentResolver();
            Uri collection = MediaStore.Files.getContentUri("external");
            Uri existingUri = findMediaStoreBackupUri(cr, collection);

            try {
                Uri targetUri = existingUri;
                if (targetUri == null) {
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.MediaColumns.DISPLAY_NAME, BACKUP_FILE_NAME);
                    values.put(MediaStore.MediaColumns.MIME_TYPE, "application/json");
                    values.put(MediaStore.MediaColumns.RELATIVE_PATH, BACKUP_RELATIVE_PATH);
                    targetUri = cr.insert(collection, values);
                }
                if (targetUri == null) return false;
                try (OutputStream os = cr.openOutputStream(targetUri, "wt")) {
                    if (os == null) return false;
                    os.write(bytes);
                    os.flush();
                }
                return true;
            } catch (Exception ignored) {
                return false;
            }
        } else {
            try {
                File dir = new File(
                    Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOCUMENTS),
                    "UnityBackup"
                );
                if (!dir.exists() && !dir.mkdirs()) return false;
                File file = new File(dir, BACKUP_FILE_NAME);
                try (FileOutputStream fos = new FileOutputStream(file, false)) {
                    fos.write(bytes);
                    fos.flush();
                }
                return true;
            } catch (Exception ignored) {
                return false;
            }
        }
    }

    private String readSharedBackup() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ContentResolver cr = getContentResolver();
            Uri collection = MediaStore.Files.getContentUri("external");
            Uri existingUri = findMediaStoreBackupUri(cr, collection);
            if (existingUri == null) return "";
            return readTextFromUri(existingUri);
        } else {
            File file = new File(
                new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOCUMENTS), "UnityBackup"),
                BACKUP_FILE_NAME
            );
            if (!file.exists()) return "";
            try (FileInputStream fis = new FileInputStream(file)) {
                BufferedReader br = new BufferedReader(new InputStreamReader(fis, StandardCharsets.UTF_8));
                StringBuilder sb = new StringBuilder();
                String line;
                while ((line = br.readLine()) != null) {
                    sb.append(line).append('\n');
                }
                return sb.toString();
            } catch (Exception ignored) {
                return "";
            }
        }
    }

    private Uri findMediaStoreBackupUri(ContentResolver cr, Uri collection) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return null;
        String[] projection = new String[]{ MediaStore.MediaColumns._ID };
        String selection =
            MediaStore.MediaColumns.DISPLAY_NAME + "=? AND " +
            MediaStore.MediaColumns.RELATIVE_PATH + " LIKE ?";
        String[] selectionArgs = new String[]{ BACKUP_FILE_NAME, BACKUP_RELATIVE_PATH + "%" };

        try (Cursor cursor = cr.query(collection, projection, selection, selectionArgs, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                long id = cursor.getLong(0);
                return ContentUris.withAppendedId(collection, id);
            }
        } catch (Exception ignored) {
            // Scoped storage may hide backups owned by a prior uninstall UID.
        }
        return null;
    }

    @Override
    public void onDestroy() {
        if (checkInReceiver != null) {
            try {
                unregisterReceiver(checkInReceiver);
            } catch (Exception ignored) {
                // Already unregistered
            }
            checkInReceiver = null;
        }
        super.onDestroy();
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
        /**
         * Returns true once after the "Unity" wake word launches the app so the
         * WebView automatically begins a Gemini Live HD voice session.
         */
        @JavascriptInterface
        public boolean consumeAutoStartVoice() {
            if (pendingAutoStartVoice) {
                pendingAutoStartVoice = false;
                return true;
            }
            return false;
        }

        /**
         * Returns pending inline notification button action JSON (Going / Delay 15m / Skip)
         * and clears it atomically so JS logs it into dailyHistory.
         */
        @JavascriptInterface
        public String consumePendingCheckInAction() {
            SharedPreferences prefs = getSharedPreferences(UnityCheckInActionReceiver.PREFS, Context.MODE_PRIVATE);
            String json = prefs.getString(UnityCheckInActionReceiver.KEY_PENDING_JSON, "");
            if (json != null && !json.isEmpty()) {
                prefs.edit().remove(UnityCheckInActionReceiver.KEY_PENDING_JSON).apply();
                return json;
            }
            return "";
        }

        /**
         * Posts an ongoing heads-up check-in notification with 3 inline action buttons.
         */
        @JavascriptInterface
        public void postImportantCheckIn(int notificationId, String title, String body, boolean isCollege) {
            UnityCheckInActionReceiver.postImportantCheckIn(
                MainActivity.this,
                notificationId,
                title,
                body,
                isCollege
            );
        }

        @JavascriptInterface
        public void pauseWakeWordService() {
            try {
                Intent intent = new Intent(MainActivity.this, UnityWakeWordService.class);
                intent.setAction(UnityWakeWordService.ACTION_PAUSE);
                startService(intent);
            } catch (IllegalStateException | SecurityException ignored) {
                // Safe no-op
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
            Calendar.getInstance(TimeZone.getTimeZone(UnitySleepAlarmReceiver.IST_TIMEZONE_ID));
            UnitySleepAlarmReceiver.scheduleDailyAlarms(MainActivity.this, bedtime, wakeTime);
        }

        @JavascriptInterface
        public void scheduleTaskReminder(int id, String title, String hhmm, boolean isImportant) {
            UnityTaskAlarmReceiver.scheduleReminder(MainActivity.this, id, title, hhmm, isImportant);
        }

        @JavascriptInterface
        public void cancelTaskReminder(int id) {
            UnityTaskAlarmReceiver.cancelReminder(MainActivity.this, id);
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
        public boolean saveBackupToDocuments(String json) {
            return writeSharedBackup(json);
        }

        @JavascriptInterface
        public String readBackupFromDocuments() {
            return readSharedBackup();
        }

        @JavascriptInterface
        public void pickBackupFile() {
            try {
                Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("*/*");
                intent.putExtra(
                    Intent.EXTRA_MIME_TYPES,
                    new String[]{ "application/json", "text/plain" }
                );
                startActivityForResult(intent, REQ_PICK_BACKUP);
            } catch (Exception ignored) {
                // Safe no-op
            }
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
