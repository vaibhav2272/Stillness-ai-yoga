# Keep source lines for debugging stack traces
-keepattributes SourceFile,LineNumberTable

# Keep UnityNative JavaScript bridge interface methods
-keepclassmembers class com.vaibhav.stillnessunity.MainActivity$UnityNativeBridge {
    @android.webkit.JavascriptInterface <methods>;
}

# Keep Vosk & JNA JNI classes for offline "Unity" wake-word detection
-keep class com.sun.jna.** { *; }
-keep class * implements com.sun.jna.** { *; }
-keep class org.vosk.** { *; }
-dontwarn java.awt.**
