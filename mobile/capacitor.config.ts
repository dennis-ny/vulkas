import type { CapacitorConfig } from "@capacitor/cli";

const serverUrl = process.env.VULKAS_MOBILE_URL || "https://vulkas.web.id";

const config: CapacitorConfig = {
  appId: "id.web.vulkas.app",
  appName: "VULKAS",
  webDir: "www",
  server: {
    // Mode Hosted URL: APK cukup dibuild sekali, setiap update web di https://vulkas.web.id
    // otomatis langsung muncul di APK tanpa perlu build ulang.
    url: serverUrl,
    cleartext: false,
    androidScheme: "https",
  },
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    PushNotifications: {
      presentationOptions: ["badge", "sound", "alert"],
    },
  },
};

export default config;
