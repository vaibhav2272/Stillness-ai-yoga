package com.vaibhav.stillnessunity;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.content.res.AssetManager;
import android.media.MediaPlayer;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.util.Log;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;
import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import org.vosk.Model;
import org.vosk.Recognizer;
import org.vosk.android.RecognitionListener;
import org.vosk.android.SpeechService;

/**
 * Real continuous offline wake-word Foreground Service powered by Vosk Android
 * (no API key required). Listens strictly for "unity" using grammar ["unity", "[unk]"].
 *
 * Model resolution order:
 *   1. Already unpacked filesDir/model-unity (instant offline start)
 *   2. Bundled APK assets/model-unity (copied once — 100% offline from first launch!)
 *   3. One-time fallback download of vosk-model-small-en-in-0.4.zip (only if built without CI step)
 *
 * Cleanly stops & releases the microphone on ACTION_PAUSE during Gemini Live HD handoff
 * and restarts on ACTION_START when the live voice session ends.
 */
public class UnityWakeWordService extends Service implements RecognitionListener {
    private static final String TAG = "UnityWakeWordService";

    public static final String ACTION_START = "com.vaibhav.stillnessunity.ACTION_START_WAKE";
    public static final String ACTION_PAUSE = "com.vaibhav.stillnessunity.ACTION_PAUSE_WAKE";
    public static final String ACTION_STOP = "com.vaibhav.stillnessunity.ACTION_STOP_WAKE";
    public static final String ACTION_WAKE_TRIGGERED = "com.vaibhav.stillnessunity.ACTION_WAKE_TRIGGERED";

    private static final String CHANNEL_ID = "unity-wake-service";
    private static final int NOTIFICATION_ID = 4101;
    private static final float SAMPLE_RATE = 16000.0f;
    private static final String WAKE_GRAMMAR = "[\"unity\", \"[unk]\"]";
    private static final String ASSET_MODEL_DIR = "model-unity";
    private static final String FALLBACK_MODEL_ZIP_URL =
        "https://alphacephei.com/vosk/models/vosk-model-small-en-in-0.4.zip";

    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private volatile boolean isPausedForLive = false;
    private volatile boolean isInitializing = false;
    private volatile boolean isDestroyed = false;
    private long lastWakeLaunchMs = 0L;

    private Model model;
    private SpeechService speechService;

    private final Runnable retryListenTask = () -> {
        if (!isPausedForLive && !isDestroyed && model != null && speechService == null) {
            startSpeechService();
        }
    };

    @Override
    public void onCreate() {
        super.onCreate();
        isDestroyed = false;
        ensureChannel();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getAction() : ACTION_START;

        if (ACTION_STOP.equals(action)) {
            mainHandler.removeCallbacks(retryListenTask);
            stopListeningEngine();
            releaseModel();
            stopForeground(STOP_FOREGROUND_REMOVE);
            stopSelf();
            return START_NOT_STICKY;
        }

        if (ACTION_WAKE_TRIGGERED.equals(action)) {
            handleWakeTriggered();
            return START_STICKY;
        }

        if (ACTION_PAUSE.equals(action)) {
            // Cleanly stop Vosk & release the mic so Gemini Live HD owns audio exclusively.
            isPausedForLive = true;
            mainHandler.removeCallbacks(retryListenTask);
            stopListeningEngine();
            updateNotification("Unity Live is active");
            return START_STICKY;
        }

        // ACTION_START — ensure foreground service starts safely on Android 14+.
        isPausedForLive = false;
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO)
                != PackageManager.PERMISSION_GRANTED) {
            updateNotification("Allow microphone permission for \"Unity\" wake word");
            stopSelf();
            return START_NOT_STICKY;
        }

        Notification note = buildNotification("Unity wake word active");
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(
                NOTIFICATION_ID,
                note,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
            );
        } else {
            startForeground(NOTIFICATION_ID, note);
        }

        startOrLoadVoskAsync();
        return START_STICKY;
    }

    private void startOrLoadVoskAsync() {
        if (isPausedForLive || isDestroyed) return;
        if (speechService != null) return;
        if (model != null) {
            startSpeechService();
            return;
        }
        if (isInitializing) return;
        isInitializing = true;

        executor.execute(() -> {
            try {
                File modelDir = new File(getFilesDir(), ASSET_MODEL_DIR);

                // 1) Try copying pre-bundled APK assets/model-unity on first launch (100% offline!).
                if (!isValidModelDir(modelDir)) {
                    if (hasBundledAssetModel()) {
                        updateNotification("Unpacking offline \"Unity\" wake-word model…");
                        deleteRecursive(modelDir);
                        copyAssetFolder(getAssets(), ASSET_MODEL_DIR, modelDir);
                    }
                }

                // 2) Fallback: download once only if APK was built locally without bundled assets.
                if (!isValidModelDir(modelDir)) {
                    updateNotification("Downloading offline \"Unity\" wake-word model…");
                    downloadAndExtractModel(modelDir);
                }

                if (isDestroyed || isPausedForLive) {
                    isInitializing = false;
                    return;
                }

                if (!isValidModelDir(modelDir)) {
                    updateNotification("Unity wake word waiting for model");
                    isInitializing = false;
                    return;
                }

                model = new Model(modelDir.getAbsolutePath());
                isInitializing = false;
                if (!isPausedForLive && !isDestroyed) {
                    startSpeechService();
                }
            } catch (Exception ex) {
                Log.w(TAG, "Vosk model setup failed: " + ex.getMessage());
                isInitializing = false;
                updateNotification("Unity wake word active (retry pending)");
            }
        });
    }

    private boolean isValidModelDir(File dir) {
        return dir.exists()
            && dir.isDirectory()
            && new File(dir, "am").exists()
            && new File(dir, "conf").exists();
    }

    private boolean hasBundledAssetModel() {
        try {
            String[] entries = getAssets().list(ASSET_MODEL_DIR);
            return entries != null && entries.length > 0;
        } catch (IOException e) {
            return false;
        }
    }

    private void copyAssetFolder(AssetManager assets, String assetPath, File outDir) throws IOException {
        String[] children = assets.list(assetPath);
        if (children == null || children.length == 0) {
            File parent = outDir.getParentFile();
            if (parent != null && !parent.exists()) parent.mkdirs();
            try (InputStream in = assets.open(assetPath);
                 OutputStream out = new FileOutputStream(outDir)) {
                byte[] buf = new byte[16384];
                int len;
                while ((len = in.read(buf)) != -1) {
                    if (isDestroyed) return;
                    out.write(buf, 0, len);
                }
            }
            return;
        }

        if (!outDir.exists() && !outDir.mkdirs()) {
            throw new IOException("Cannot create dir: " + outDir.getAbsolutePath());
        }
        for (String child : children) {
            copyAssetFolder(assets, assetPath + "/" + child, new File(outDir, child));
        }
    }

    private void downloadAndExtractModel(File targetDir) throws IOException {
        File tempZip = new File(getCacheDir(), "vosk-small-en-in.zip");
        File tempExtract = new File(getCacheDir(), "vosk-extract");
        deleteRecursive(tempExtract);

        HttpURLConnection conn = null;
        try {
            URL url = new URL(FALLBACK_MODEL_ZIP_URL);
            conn = (HttpURLConnection) url.openConnection();
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(30000);
            conn.connect();

            if (conn.getResponseCode() != HttpURLConnection.HTTP_OK) {
                throw new IOException("HTTP " + conn.getResponseCode());
            }

            try (InputStream in = new BufferedInputStream(conn.getInputStream());
                 FileOutputStream out = new FileOutputStream(tempZip)) {
                byte[] buffer = new byte[16384];
                int count;
                while ((count = in.read(buffer)) != -1) {
                    if (isDestroyed) return;
                    out.write(buffer, 0, count);
                }
            }
        } finally {
            if (conn != null) conn.disconnect();
        }

        String extractCanonical = tempExtract.getCanonicalPath() + File.separator;
        try (ZipInputStream zis = new ZipInputStream(new BufferedInputStream(new FileInputStream(tempZip)))) {
            ZipEntry entry;
            byte[] buffer = new byte[16384];
            while ((entry = zis.getNextEntry()) != null) {
                File outFile = new File(tempExtract, entry.getName());
                if (!outFile.getCanonicalPath().startsWith(extractCanonical)) {
                    throw new IOException("Unsafe zip entry: " + entry.getName());
                }
                if (entry.isDirectory()) {
                    outFile.mkdirs();
                } else {
                    File parent = outFile.getParentFile();
                    if (parent != null && !parent.exists()) parent.mkdirs();
                    try (FileOutputStream fos = new FileOutputStream(outFile)) {
                        int len;
                        while ((len = zis.read(buffer)) > 0) {
                            fos.write(buffer, 0, len);
                        }
                    }
                }
                zis.closeEntry();
            }
        }

        File[] children = tempExtract.listFiles();
        File extractedRoot = tempExtract;
        if (children != null && children.length == 1 && children[0].isDirectory()) {
            extractedRoot = children[0];
        }

        deleteRecursive(targetDir);
        if (!extractedRoot.renameTo(targetDir)) {
            throw new IOException("Could not move Vosk model to " + targetDir.getAbsolutePath());
        }

        tempZip.delete();
        deleteRecursive(tempExtract);
    }

    private void deleteRecursive(File file) {
        if (file == null || !file.exists()) return;
        File[] children = file.listFiles();
        if (children != null) {
            for (File child : children) deleteRecursive(child);
        }
        file.delete();
    }

    private synchronized void startSpeechService() {
        if (model == null || isPausedForLive || isDestroyed) return;
        mainHandler.removeCallbacks(retryListenTask);
        stopListeningEngine();
        try {
            Recognizer recognizer = new Recognizer(model, SAMPLE_RATE, WAKE_GRAMMAR);
            speechService = new SpeechService(recognizer, SAMPLE_RATE);
            speechService.startListening(this);
            updateNotification("Unity wake word active");
        } catch (Exception ex) {
            Log.w(TAG, "Failed to start Vosk SpeechService: " + ex.getMessage());
            speechService = null;
            mainHandler.postDelayed(retryListenTask, 2500L);
        }
    }

    private synchronized void stopListeningEngine() {
        if (speechService != null) {
            try {
                speechService.stop();
                speechService.shutdown();
            } catch (Exception ignored) {
                // Safe cleanup
            }
            speechService = null;
        }
    }

    private synchronized void releaseModel() {
        if (model != null) {
            try {
                model.close();
            } catch (Exception ignored) {
                // Safe cleanup
            }
            model = null;
        }
    }

    private void checkForUnityKeyword(String hypothesisJson) {
        if (isPausedForLive || hypothesisJson == null) return;
        String lower = hypothesisJson.toLowerCase(Locale.ROOT);
        if (lower.contains("\"unity\"") || lower.matches(".*\\bunity\\b.*")) {
            handleWakeTriggered();
        }
    }

    @Override
    public void onPartialResult(String hypothesis) {
        checkForUnityKeyword(hypothesis);
    }

    @Override
    public void onResult(String hypothesis) {
        checkForUnityKeyword(hypothesis);
    }

    @Override
    public void onFinalResult(String hypothesis) {
        checkForUnityKeyword(hypothesis);
    }

    @Override
    public void onError(Exception exception) {
        Log.w(TAG, "Vosk recognition error: " + (exception != null ? exception.getMessage() : "unknown"));
        // Recover automatically after brief mic interruption unless paused for Gemini Live.
        if (!isPausedForLive && !isDestroyed) {
            stopListeningEngine();
            mainHandler.removeCallbacks(retryListenTask);
            mainHandler.postDelayed(retryListenTask, 2000L);
        }
    }

    @Override
    public void onTimeout() {
        if (!isPausedForLive && !isDestroyed) {
            startSpeechService();
        }
    }

    /**
     * Plays the bundled native ting_tong chime and brings MainActivity forward
     * (loading offline.html automatically when offline). Debounced 2.5s.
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
            channel.setDescription("Offline \"Unity\" wake-word engine running quietly in the background.");
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (nm != null) nm.createNotificationChannel(channel);
        }
    }

    private void updateNotification(String text) {
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (nm != null) {
            nm.notify(NOTIFICATION_ID, buildNotification(text));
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
    public void onDestroy() {
        isDestroyed = true;
        mainHandler.removeCallbacks(retryListenTask);
        stopListeningEngine();
        releaseModel();
        executor.shutdownNow();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
