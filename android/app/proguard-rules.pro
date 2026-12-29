# R8 rules (release builds: minifyEnabled + shrinkResources).
#
# Capacitor already ships consumer rules (node_modules/@capacitor/android/capacitor/proguard-rules.pro)
# that keep every class extending com.getcapacitor.Plugin and its @PluginMethod methods, which covers
# all plugins in this app (camera, barcode-scanner, secure-storage, …). The rules below add safety for
# the WebView bridge and keep stack traces readable with the mapping file.

# Methods exposed to the WebView bridge must keep their names.
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

# Plugin annotations are read at runtime.
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod

# Readable crash reports: keep line numbers, hide original file names.
# Archive app/build/outputs/mapping/release/mapping.txt for every release to deobfuscate traces.
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile

# Capacitor reads the annotations of its plugins while the app runs: the name of each plugin and the Android permissions it
# needs. Its own rules keep the plugins, but R8 still removes the annotations if their types are not kept. Without them
# location, camera, notifications and the scanner fail in the release build, and only there.
# scripts/dev/android-release.sh checks that they are still there.
-keep @interface com.getcapacitor.annotation.** { *; }
