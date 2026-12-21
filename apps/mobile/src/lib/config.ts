import { Platform } from "react-native";

function resolveApiUrl(): string {
  const raw = (process.env.EXPO_PUBLIC_API_URL || "http://localhost:4000").replace(/\/+$/, "");
  // The Android emulator reaches the host machine at 10.0.2.2, not localhost.
  if (Platform.OS === "android") return raw.replace(/\/\/(localhost|127\.0\.0\.1)(?=[:/]|$)/, "//10.0.2.2");
  return raw;
}

export const API_URL = resolveApiUrl();
export const WS_URL = API_URL.replace(/^http/, "ws") + "/ws";

export const DEV_LOGIN = process.env.EXPO_PUBLIC_DEV_LOGIN === "true";

export const GOOGLE_CLIENT_IDS = {
  web: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || "",
  android: process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID || "",
  ios: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID || "",
};

/** The Google client id for this platform, or "" when not configured. */
export function googleClientIdForPlatform(): string {
  if (Platform.OS === "android") return GOOGLE_CLIENT_IDS.android;
  if (Platform.OS === "ios") return GOOGLE_CLIENT_IDS.ios;
  return GOOGLE_CLIENT_IDS.web;
}

export const ALLOWED_DOMAIN = "nitkkr.ac.in";
