import { useEffect } from "react";
import { Platform } from "react-native";
import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { router } from "expo-router";
import { api, client } from "./api";

if (Platform.OS !== "web") {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: true,
    }),
  });
}

/** Ask for permission and register this device's Expo push token. Physical devices only. */
export async function registerForPush(): Promise<string | null> {
  if (Platform.OS === "web" || !Device.isDevice) return null;
  try {
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("default", {
        name: "Navigator",
        importance: Notifications.AndroidImportance.DEFAULT,
      });
    }
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== "granted") status = (await Notifications.requestPermissionsAsync()).status;
    if (status !== "granted") return null;
    const projectId =
      (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId ?? Constants.easConfig?.projectId;
    const { data } = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
    await client.call(api.me.registerPush, { token: data, platform: Platform.OS === "ios" ? "ios" : "android" });
    return data;
  } catch (e) {
    // Expo Go on Android (SDK 53+) can't get push tokens; a dev build can.
    console.warn("Push registration skipped:", e instanceof Error ? e.message : e);
    return null;
  }
}

function routeFor(data: unknown): string | null {
  const route = (data as { route?: unknown } | null)?.route;
  return typeof route === "string" && route.startsWith("/") ? route : null;
}

/** Register on login and route notification taps by `data.route`. */
export function usePushNotifications(enabled: boolean) {
  useEffect(() => {
    if (!enabled || Platform.OS === "web") return;
    void registerForPush();
    const last = Notifications.getLastNotificationResponse();
    const initial = routeFor(last?.notification.request.content.data);
    if (initial) setTimeout(() => router.push(initial as never), 300);
    const sub = Notifications.addNotificationResponseReceivedListener((resp) => {
      const r = routeFor(resp.notification.request.content.data);
      if (r) router.push(r as never);
    });
    return () => sub.remove();
  }, [enabled]);
}
