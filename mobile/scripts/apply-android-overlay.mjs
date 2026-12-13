#!/usr/bin/env node
/**
 * Menerapkan overlay native Android VULKAS (AndroidManifest.xml, MainActivity.kt,
 * VulkasFirebaseMessagingService.kt, serta konfigurasi Gradle Kotlin + Firebase Messaging)
 * setelah `npx cap add android` dijalankan.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const mobileDir = path.resolve(__dirname, "..");
const overlayDir = path.join(mobileDir, "android-overlay");
const androidDir = path.join(mobileDir, "android");
const appMainDir = path.join(androidDir, "app", "src", "main");
const pkgDir = path.join(appMainDir, "java", "id", "web", "vulkas", "app");

if (!fs.existsSync(androidDir)) {
  console.error(
    "[vulkas-mobile] Folder mobile/android belum ada. Jalankan `npm run cap:add:android` terlebih dahulu.",
  );
  process.exit(1);
}

// 1. Salin AndroidManifest.xml
fs.copyFileSync(
  path.join(overlayDir, "AndroidManifest.xml"),
  path.join(appMainDir, "AndroidManifest.xml"),
);

// 2. Ganti MainActivity.java default dengan MainActivity.kt + VulkasFirebaseMessagingService.kt
fs.mkdirSync(pkgDir, { recursive: true });
const legacyMainJava = path.join(pkgDir, "MainActivity.java");
if (fs.existsSync(legacyMainJava)) {
  fs.unlinkSync(legacyMainJava);
}
const staleLocationPlugin = path.join(pkgDir, "VulkasLocationPlugin.kt");
if (fs.existsSync(staleLocationPlugin)) {
  fs.unlinkSync(staleLocationPlugin);
}
fs.copyFileSync(
  path.join(overlayDir, "MainActivity.kt"),
  path.join(pkgDir, "MainActivity.kt"),
);
fs.copyFileSync(
  path.join(overlayDir, "VulkasFirebaseMessagingService.kt"),
  path.join(pkgDir, "VulkasFirebaseMessagingService.kt"),
);
fs.copyFileSync(
  path.join(overlayDir, "VulkasStatusNotificationPlugin.kt"),
  path.join(pkgDir, "VulkasStatusNotificationPlugin.kt"),
);

// 2b. Salin seluruh resource ikon launcher, ikon notifikasi (ic_stat_vulkas), & splash VULKAS
const overlayResDir = path.join(overlayDir, "res");
const targetResDir = path.join(appMainDir, "res");
if (fs.existsSync(overlayResDir)) {
  // Bersihkan vector drawable bawaan Android Studio agar selalu memakai ikon VULKAS
  const staleResFiles = [
    path.join(targetResDir, "drawable-v24", "ic_launcher_foreground.xml"),
    path.join(targetResDir, "drawable", "ic_launcher_background.xml"),
  ];
  for (const staleFile of staleResFiles) {
    if (fs.existsSync(staleFile)) {
      fs.unlinkSync(staleFile);
    }
  }
  fs.cpSync(overlayResDir, targetResDir, { recursive: true, force: true });
}

// 3. Patch mobile/android/build.gradle untuk plugin Kotlin & Google Services
const rootGradlePath = path.join(androidDir, "build.gradle");
if (fs.existsSync(rootGradlePath)) {
  let rootGradle = fs.readFileSync(rootGradlePath, "utf8");
  const additions = [];
  if (!rootGradle.includes("kotlin-gradle-plugin")) {
    additions.push("        classpath 'org.jetbrains.kotlin:kotlin-gradle-plugin:1.9.25'");
  }
  if (!rootGradle.includes("com.google.gms:google-services")) {
    additions.push("        classpath 'com.google.gms:google-services:4.4.2'");
  }
  if (additions.length > 0) {
    rootGradle = rootGradle.replace(
      /(dependencies\s*\{)/,
      `$1\n${additions.join("\n")}`,
    );
    fs.writeFileSync(rootGradlePath, rootGradle, "utf8");
  }
}

// 4. Patch mobile/android/app/build.gradle untuk Kotlin + Firebase Messaging
const appGradlePath = path.join(androidDir, "app", "build.gradle");
if (fs.existsSync(appGradlePath)) {
  let appGradle = fs.readFileSync(appGradlePath, "utf8");

  if (!appGradle.includes("kotlin-android")) {
    appGradle = appGradle.replace(
      "apply plugin: 'com.android.application'",
      "apply plugin: 'com.android.application'\napply plugin: 'kotlin-android'",
    );
  }

  if (!appGradle.includes("com.google.firebase:firebase-messaging")) {
    appGradle = appGradle.replace(
      /(dependencies\s*\{)/,
      "$1\n    implementation 'com.google.firebase:firebase-messaging:24.1.0'\n    implementation 'androidx.core:core-ktx:1.13.1'",
    );
  }

  // Pastikan kotlinOptions jvmTarget konsisten dengan Java
  if (!appGradle.includes("kotlinOptions")) {
    appGradle = appGradle.replace(
      /(android\s*\{)/,
      "$1\n    kotlinOptions {\n        jvmTarget = '21'\n    }",
    );
  }

  fs.writeFileSync(appGradlePath, appGradle, "utf8");
}

console.log("[vulkas-mobile] Overlay Android VULKAS berhasil diterapkan.");
console.log(
  "[vulkas-mobile] Pastikan file google-services.json dari Firebase Console sudah disalin ke: mobile/android/app/google-services.json",
);
