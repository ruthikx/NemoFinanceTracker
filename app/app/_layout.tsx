import { useEffect, useState } from "react";
import { Image, Platform, StyleSheet, Text, View } from "react-native";
import * as Notifications from "expo-notifications";
import Constants from "expo-constants";
import { Stack } from "expo-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StatusBar } from "expo-status-bar";
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg";
import { apiRequest } from "../src/api/client";
import {
  configureForegroundNotifications,
  ensureAndroidNotificationChannel,
  navigateFromNotificationResponse,
} from "../src/notifications";
import { type OnboardingState, useSession } from "../src/store/session";
import { darkGoldTheme } from "../src/theme/theme";

export const unstable_settings = {
  initialRouteName: "(tabs)",
};

configureForegroundNotifications();

const nemoLogo = require("../assets/nemo-logo.png");

async function registerForPushNotificationsAsync() {
  if (Platform.OS === "web") return;

  const existingPermission = await Notifications.getPermissionsAsync();
  let status = existingPermission.status;

  if (status !== "granted") {
    const requestedPermission = await Notifications.requestPermissionsAsync();
    status = requestedPermission.status;
  }

  if (status !== "granted") {
    console.warn("Push-notification permission was not granted.");
    return;
  }

  const projectId =
    Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;

  if (!projectId) {
    console.warn("Unable to get Expo push token: missing EAS project ID.");
    return;
  }

  const token = await Notifications.getExpoPushTokenAsync({ projectId });
  console.log("Expo push token:", token.data);
  return token.data;
}

export default function RootLayout() {
  const [queryClient] = useState(() => new QueryClient());
  const loadSession = useSession((state) => state.loadSession);
  const updateUser = useSession((state) => state.updateUser);
  const accessToken = useSession((state) => state.accessToken);
  const user = useSession((state) => state.user);
  const loaded = useSession((state) => state.loaded);
  const [onboardingChecked, setOnboardingChecked] = useState(false);

  useEffect(() => {
    void loadSession();
    void ensureAndroidNotificationChannel();
    void registerForPushNotificationsAsync().catch((error) => {
      console.error("Unable to register for push notifications:", error);
    });
  }, [loadSession]);

  useEffect(() => {
    if (!loaded) return;
    if (!accessToken) {
      setOnboardingChecked(false);
      return;
    }
    if (user?.onboarding?.status !== undefined) {
      setOnboardingChecked(true);
      return;
    }

    let cancelled = false;
    apiRequest<{
      user?: { name?: string; email?: string; onboarding?: OnboardingState } | null;
    }>("/me", { token: accessToken, timeoutMs: 8_000 })
      .then(async (result) => {
        if (cancelled) return;
        if (result.user) {
          await updateUser({
            ...(result.user.name ? { name: result.user.name } : {}),
            ...(result.user.email ? { email: result.user.email } : {}),
            onboarding: result.user.onboarding ?? { status: "complete" },
          });
        }
      })
      .catch(() => {
        // Non-fatal if offline; avoid trapping existing users in onboarding
      })
      .finally(() => {
        if (!cancelled) setOnboardingChecked(true);
      });

    return () => {
      cancelled = true;
    };
  }, [loaded, accessToken, user?.onboarding?.status, updateUser]);

  const isAuthenticated = Boolean(accessToken);
  const ready = loaded && (!isAuthenticated || user?.onboarding?.status !== undefined || onboardingChecked);
  const needsOnboarding =
    isAuthenticated && Boolean(user?.onboarding && user.onboarding.status !== "complete");

  useEffect(() => {
    if (!ready || !isAuthenticated || needsOnboarding || Platform.OS === "web") return;

    void Notifications.getLastNotificationResponseAsync().then(navigateFromNotificationResponse);
    const subscription = Notifications.addNotificationResponseReceivedListener(
      navigateFromNotificationResponse,
    );
    return () => subscription.remove();
  }, [ready, isAuthenticated, needsOnboarding]);

  return (
    <QueryClientProvider client={queryClient}>
      <StatusBar style="light" />
      {!ready ? (
        <View style={styles.splashRoot}>
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <Svg width="100%" height="100%" viewBox="0 0 400 860" preserveAspectRatio="xMidYMid slice">
              <Defs>
                <RadialGradient id="bootGlow" cx="50%" cy="46%" r="44%">
                  <Stop offset="0%" stopColor="#D99B26" stopOpacity="0.40" />
                  <Stop offset="48%" stopColor="#8F5E0F" stopOpacity="0.16" />
                  <Stop offset="100%" stopColor="#090806" stopOpacity="0" />
                </RadialGradient>
              </Defs>
              <Rect x="0" y="0" width="400" height="860" fill="#090806" />
              <Rect x="0" y="0" width="400" height="860" fill="url(#bootGlow)" />
            </Svg>
          </View>

          <View style={styles.splashBadge}>
            <Image source={nemoLogo} style={styles.splashLogo} resizeMode="contain" />
          </View>
          <Text style={styles.splashTitle}>Nemo</Text>
          <Text style={styles.splashSub}>Smart money, smarter life</Text>
        </View>
      ) : (
        <Stack screenOptions={{ contentStyle: { backgroundColor: darkGoldTheme.bg } }}>
          <Stack.Protected guard={!isAuthenticated}>
            <Stack.Screen name="(auth)" options={{ headerShown: false }} />
          </Stack.Protected>
          <Stack.Protected guard={isAuthenticated && needsOnboarding}>
            <Stack.Screen name="(onboarding)" options={{ headerShown: false }} />
          </Stack.Protected>
          <Stack.Protected guard={isAuthenticated && !needsOnboarding}>
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          </Stack.Protected>
        </Stack>
      )}
    </QueryClientProvider>
  );
}

const styles = StyleSheet.create({
  splashRoot: {
    flex: 1,
    backgroundColor: darkGoldTheme.bg,
    alignItems: "center",
    justifyContent: "center",
  },
  splashBadge: {
    width: 118,
    height: 118,
    borderRadius: 34,
    backgroundColor: "rgba(32, 24, 10, 0.92)",
    borderWidth: 1.5,
    borderColor: darkGoldTheme.cardBorderStrong,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: darkGoldTheme.gold,
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.45,
    shadowRadius: 26,
    elevation: 14,
    marginBottom: 18,
  },
  splashLogo: {
    width: 92,
    height: 92,
  },
  splashTitle: {
    color: darkGoldTheme.textPrimary,
    fontSize: 32,
    fontWeight: "800",
    letterSpacing: -0.6,
  },
  splashSub: {
    color: darkGoldTheme.textSecondary,
    fontSize: 14,
    fontWeight: "500",
    marginTop: 4,
  },
});
