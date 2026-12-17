import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { router } from "expo-router";

const ALLOWED_ROUTES = new Set([
  "/(tabs)",
  "/(tabs)/money",
  "/(tabs)/nemo",
  "/(tabs)/plan",
  "/(tabs)/settings",
]);

export function configureForegroundNotifications() {
  if (Platform.OS === "web") return;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

export async function ensureAndroidNotificationChannel() {
  if (Platform.OS !== "android") return;
  await Notifications.setNotificationChannelAsync("default", {
    name: "Nemo notifications",
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 250, 250, 250],
    lightColor: "#D99B26",
  });
}

export function navigateFromNotificationResponse(
  response: Notifications.NotificationResponse | null | undefined,
) {
  const route = response?.notification.request.content.data?.route;
  if (typeof route === "string" && ALLOWED_ROUTES.has(route)) {
    router.push(
      route as "/(tabs)" | "/(tabs)/money" | "/(tabs)/nemo" | "/(tabs)/plan" | "/(tabs)/settings",
    );
  }
}
