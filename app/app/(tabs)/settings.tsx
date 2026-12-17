import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useFocusEffect } from "expo-router";
import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg";
import { apiRequest } from "../../src/api/client";
import { AuthError, GoldButton } from "../../src/components/AuthUI";
import { TabIcon } from "../../src/components/GoldIcons";
import { ensureAndroidNotificationChannel } from "../../src/notifications";
import { useSession } from "../../src/store/session";
import { darkGoldTheme, radii, spacing } from "../../src/theme/theme";

const nemoLogo = require("../../assets/nemo-logo.png");

type NotificationPrefs = {
  budget: boolean;
  goals: boolean;
  spendLimit: boolean;
  monthlySummary: boolean;
};

const PREF_ITEMS: Array<{
  key: keyof NotificationPrefs;
  title: string;
  subtitle: string;
}> = [
  {
    key: "budget",
    title: "Budget alerts",
    subtitle: "Notify when a category nears or exceeds its limit",
  },
  {
    key: "goals",
    title: "Goal milestones",
    subtitle: "Celebrate savings targets and contributions",
  },
  {
    key: "spendLimit",
    title: "Safe-to-spend reminders",
    subtitle: "Daily check-ins when spending runs high",
  },
  {
    key: "monthlySummary",
    title: "Monthly summary",
    subtitle: "Recap of income, expenses, and savings",
  },
];

export default function SettingsScreen() {
  const token = useSession((state) => state.accessToken);
  const refreshToken = useSession((state) => state.refreshToken);
  const sessionUser = useSession((state) => state.user);
  const setSession = useSession((state) => state.setSession);
  const clearSession = useSession((state) => state.clearSession);

  const [name, setName] = useState(sessionUser?.name ?? "");
  const [email, setEmail] = useState(sessionUser?.email ?? "");
  const [notificationPrefs, setNotificationPrefs] = useState<NotificationPrefs>({
    budget: true,
    goals: true,
    spendLimit: true,
    monthlySummary: true,
  });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pushLoading, setPushLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    if (!token) return;
    setError("");
    try {
      const result = await apiRequest<{
        user: { name: string; email: string; notificationPrefs?: Partial<NotificationPrefs> } | null;
      }>("/me", { token });
      if (result.user) {
        setName(result.user.name);
        setEmail(result.user.email);
        if (result.user.notificationPrefs) {
          setNotificationPrefs((prev) => ({ ...prev, ...result.user!.notificationPrefs }));
        }
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load profile");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  async function refresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  async function saveProfile() {
    const cleanName = name.trim();
    if (!token || !cleanName) {
      setError("Name cannot be empty.");
      return;
    }
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await apiRequest("/me", {
        method: "PATCH",
        token,
        body: { name: cleanName, notificationPrefs },
      });
      if (refreshToken && sessionUser) {
        await setSession(token, refreshToken, { ...sessionUser, name: cleanName });
      }
      setNotice("Profile and notification preferences saved.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save settings");
    } finally {
      setSaving(false);
    }
  }

  async function enableNotifications() {
    if (!token) return;
    setPushLoading(true);
    setError("");
    setNotice("");
    try {
      await ensureAndroidNotificationChannel();
      const permission = await Notifications.requestPermissionsAsync();
      if (!permission.granted) {
        setError("Notification permission was not granted.");
        return;
      }
      const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined;
      const pushToken = await Notifications.getExpoPushTokenAsync(
        projectId ? { projectId } : undefined,
      );
      await apiRequest("/push-tokens", {
        method: "POST",
        token,
        body: { token: pushToken.data },
      });
      setNotice("Push notifications enabled for this device.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not enable notifications");
    } finally {
      setPushLoading(false);
    }
  }

  async function logout() {
    if (token) await apiRequest("/auth/logout", { method: "POST", token }).catch(() => undefined);
    await clearSession();
  }

  function deleteAccount() {
    Alert.alert("Delete account", "This permanently removes all Nemo data.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          if (!token) return;
          try {
            await apiRequest("/me", { method: "DELETE", token });
            await clearSession("signup");
          } catch (reason) {
            setError(reason instanceof Error ? reason.message : "Could not delete account");
          }
        },
      },
    ]);
  }

  function togglePreference(key: keyof NotificationPrefs) {
    setNotice("");
    setNotificationPrefs((items) => ({ ...items, [key]: !items[key] }));
  }

  return (
    <View style={styles.root}>
      {/* Ambient dark-gold radial backdrop */}
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Svg width="100%" height="100%" viewBox="0 0 400 860" preserveAspectRatio="xMidYMid slice">
          <Defs>
            <RadialGradient id="settingsTopGlow" cx="50%" cy="18%" r="54%">
              <Stop offset="0%" stopColor="#D99B26" stopOpacity="0.34" />
              <Stop offset="45%" stopColor="#8F5E0F" stopOpacity="0.14" />
              <Stop offset="100%" stopColor="#090806" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Rect x="0" y="0" width="400" height="860" fill="#090806" />
          <Rect x="0" y="0" width="400" height="520" fill="url(#settingsTopGlow)" />
        </Svg>
      </View>

      <SafeAreaView style={styles.safeArea} edges={["top"]}>
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={refresh}
                tintColor={darkGoldTheme.goldBright}
                colors={[darkGoldTheme.goldBright]}
              />
            }
          >
            {/* Header */}
            <View style={styles.header}>
              <View style={styles.headerLeft}>
                <Pressable
                  onPress={() =>
                    router.canGoBack() ? router.back() : router.navigate("/(tabs)")
                  }
                  accessibilityRole="button"
                  accessibilityLabel="Back to home"
                  hitSlop={8}
                  style={({ pressed }) => [styles.backButton, pressed && { opacity: 0.78 }]}
                >
                  <TabIcon name="back" color={darkGoldTheme.textPrimary} size={20} />
                </Pressable>
                <Text style={styles.screenTitle}>Settings</Text>
              </View>
              <View style={styles.mascotPill}>
                <Image source={nemoLogo} style={styles.mascotMini} resizeMode="contain" />
                <Text style={styles.mascotPillText}>Account</Text>
              </View>
            </View>

            {loading && !refreshing ? (
              <View style={styles.loadingWrap}>
                <ActivityIndicator color={darkGoldTheme.goldBright} />
              </View>
            ) : null}

            {/* Profile Card */}
            <View style={styles.profileCard}>
              <View pointerEvents="none" style={styles.cardTopSheen} />
              <View style={styles.identityRow}>
                <View style={styles.avatarCircle}>
                  <Image source={nemoLogo} style={styles.avatarLogo} resizeMode="contain" />
                </View>
                <View style={styles.identityMeta}>
                  <Text style={styles.identityName} numberOfLines={1}>
                    {name.trim() || "Nemo Member"}
                  </Text>
                  <Text style={styles.identityEmail} numberOfLines={1}>
                    {email || "Loading email..."}
                  </Text>
                </View>
              </View>

              <Text style={styles.fieldLabel}>Full name</Text>
              <TextInput
                accessibilityLabel="Name"
                style={styles.input}
                value={name}
                onChangeText={setName}
                placeholder="Your name"
                placeholderTextColor={darkGoldTheme.textMuted}
                selectionColor={darkGoldTheme.goldBright}
              />

              <Text style={styles.fieldLabel}>Email address</Text>
              <TextInput
                accessibilityLabel="Email"
                style={[styles.input, styles.inputDisabled]}
                value={email}
                editable={false}
                placeholder="Email"
                placeholderTextColor={darkGoldTheme.textMuted}
              />
            </View>

            {/* Notifications Section */}
            <Text style={styles.sectionTitle}>Notifications</Text>
            <View style={styles.glassCard}>
              {PREF_ITEMS.map((item, idx) => {
                const enabled = notificationPrefs[item.key];
                return (
                  <Pressable
                    key={item.key}
                    onPress={() => togglePreference(item.key)}
                    accessibilityRole="switch"
                    accessibilityState={{ checked: enabled }}
                    style={[
                      styles.prefRow,
                      idx < PREF_ITEMS.length - 1 && styles.prefRowBorder,
                    ]}
                  >
                    <View style={styles.prefTextWrap}>
                      <Text style={styles.prefTitle}>{item.title}</Text>
                      <Text style={styles.prefSubtitle}>{item.subtitle}</Text>
                    </View>
                    <View style={[styles.switchTrack, enabled && styles.switchTrackOn]}>
                      <View style={[styles.switchThumb, enabled && styles.switchThumbOn]} />
                    </View>
                  </Pressable>
                );
              })}

              <Pressable
                onPress={enableNotifications}
                disabled={pushLoading}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.outlineButton,
                  pressed && { opacity: 0.82 },
                  pushLoading && { opacity: 0.65 },
                ]}
              >
                {pushLoading ? (
                  <ActivityIndicator color={darkGoldTheme.goldBright} size="small" />
                ) : (
                  <>
                    <TabIcon name="bell" color={darkGoldTheme.goldBright} size={16} />
                    <Text style={styles.outlineButtonText}>Enable push notifications</Text>
                  </>
                )}
              </Pressable>
            </View>

            <AuthError message={error} />

            {notice ? (
              <View style={styles.noticeBox}>
                <Text style={styles.noticeText}>{notice}</Text>
              </View>
            ) : null}

            <GoldButton label="Save Changes" onPress={saveProfile} loading={saving} />

            {/* Privacy & Account */}
            <Text style={styles.sectionTitle}>Privacy & account</Text>
            <View style={styles.glassCard}>
              <Text style={styles.privacyText}>
                Nemo stores financial data for this account to calculate your dashboard and
                personalize answers. Statements and conversations can be deleted from their
                screens or by deleting your account.
              </Text>
            </View>

            <View style={styles.accountActions}>
              <Pressable
                onPress={logout}
                accessibilityRole="button"
                style={({ pressed }) => [styles.logoutButton, pressed && { opacity: 0.82 }]}
              >
                <TabIcon name="logout" color={darkGoldTheme.textPrimary} size={18} />
                <Text style={styles.logoutText}>Log out</Text>
              </Pressable>

              <Pressable
                onPress={deleteAccount}
                accessibilityRole="button"
                style={({ pressed }) => [styles.deleteButton, pressed && { opacity: 0.82 }]}
              >
                <TabIcon name="trash" color={darkGoldTheme.danger} size={17} />
                <Text style={styles.deleteText}>Delete account</Text>
              </Pressable>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: darkGoldTheme.bg,
  },
  safeArea: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: 40,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: spacing.md,
  },
  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "rgba(28, 22, 11, 0.92)",
    borderWidth: 1,
    borderColor: darkGoldTheme.cardBorder,
    alignItems: "center",
    justifyContent: "center",
  },
  screenTitle: {
    color: darkGoldTheme.textPrimary,
    fontSize: 26,
    fontWeight: "800",
    letterSpacing: -0.4,
  },
  mascotPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(28, 22, 11, 0.92)",
    borderWidth: 1,
    borderColor: darkGoldTheme.cardBorder,
    borderRadius: radii.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  mascotMini: {
    width: 18,
    height: 18,
  },
  mascotPillText: {
    color: darkGoldTheme.goldBright,
    fontSize: 12,
    fontWeight: "700",
  },
  loadingWrap: {
    paddingVertical: 12,
    alignItems: "center",
  },
  profileCard: {
    backgroundColor: darkGoldTheme.card,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: darkGoldTheme.cardBorder,
    padding: 18,
    marginBottom: spacing.md,
    overflow: "hidden",
  },
  cardTopSheen: {
    position: "absolute",
    top: 0,
    left: 28,
    right: 28,
    height: 1,
    backgroundColor: "rgba(255, 226, 150, 0.20)",
  },
  identityRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    marginBottom: 16,
  },
  avatarCircle: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: "rgba(28, 22, 11, 0.94)",
    borderWidth: 1.5,
    borderColor: darkGoldTheme.cardBorderStrong,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: darkGoldTheme.gold,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 12,
    elevation: 6,
  },
  avatarLogo: {
    width: 44,
    height: 44,
  },
  identityMeta: {
    flex: 1,
  },
  identityName: {
    color: darkGoldTheme.textPrimary,
    fontSize: 18,
    fontWeight: "800",
  },
  identityEmail: {
    color: darkGoldTheme.textSecondary,
    fontSize: 13,
    fontWeight: "500",
    marginTop: 2,
  },
  fieldLabel: {
    color: darkGoldTheme.textMuted,
    fontSize: 12,
    fontWeight: "600",
    marginBottom: 6,
  },
  input: {
    height: 48,
    borderRadius: 14,
    backgroundColor: darkGoldTheme.inputBg,
    borderWidth: 1,
    borderColor: darkGoldTheme.inputBorder,
    paddingHorizontal: 14,
    color: darkGoldTheme.textPrimary,
    fontSize: 15,
    fontWeight: "600",
    marginBottom: 12,
  },
  inputDisabled: {
    color: darkGoldTheme.textMuted,
    backgroundColor: "rgba(255, 248, 228, 0.025)",
  },
  sectionTitle: {
    color: darkGoldTheme.textPrimary,
    fontSize: 19,
    fontWeight: "800",
    letterSpacing: -0.3,
    marginTop: 8,
    marginBottom: 10,
  },
  glassCard: {
    backgroundColor: darkGoldTheme.card,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: darkGoldTheme.cardBorder,
    padding: 16,
    marginBottom: 14,
  },
  prefRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 12,
    gap: 12,
  },
  prefRowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: "rgba(218, 168, 66, 0.10)",
  },
  prefTextWrap: {
    flex: 1,
  },
  prefTitle: {
    color: darkGoldTheme.textPrimary,
    fontSize: 15,
    fontWeight: "700",
  },
  prefSubtitle: {
    color: darkGoldTheme.textMuted,
    fontSize: 12,
    marginTop: 2,
  },
  switchTrack: {
    width: 46,
    height: 26,
    borderRadius: 13,
    backgroundColor: "rgba(255, 248, 228, 0.10)",
    borderWidth: 1,
    borderColor: "rgba(218, 168, 66, 0.18)",
    padding: 3,
    justifyContent: "center",
  },
  switchTrackOn: {
    backgroundColor: darkGoldTheme.goldBright,
    borderColor: "#FBE6A2",
  },
  switchThumb: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: darkGoldTheme.textSecondary,
    alignSelf: "flex-start",
  },
  switchThumbOn: {
    backgroundColor: darkGoldTheme.textOnGold,
    alignSelf: "flex-end",
  },
  outlineButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: darkGoldTheme.cardBorderStrong,
    backgroundColor: "rgba(229, 184, 75, 0.10)",
    paddingVertical: 12,
    marginTop: 12,
  },
  outlineButtonText: {
    color: darkGoldTheme.goldBright,
    fontSize: 14,
    fontWeight: "700",
  },
  noticeBox: {
    backgroundColor: "rgba(229, 184, 75, 0.14)",
    borderColor: "rgba(229, 184, 75, 0.35)",
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 12,
  },
  noticeText: {
    color: darkGoldTheme.goldBright,
    fontSize: 13,
    fontWeight: "600",
  },
  privacyText: {
    color: darkGoldTheme.textSecondary,
    fontSize: 13,
    lineHeight: 20,
  },
  accountActions: {
    gap: 10,
  },
  logoutButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    height: 50,
    borderRadius: radii.pill,
    backgroundColor: darkGoldTheme.card,
    borderWidth: 1,
    borderColor: darkGoldTheme.cardBorder,
  },
  logoutText: {
    color: darkGoldTheme.textPrimary,
    fontSize: 15,
    fontWeight: "700",
  },
  deleteButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    height: 50,
    borderRadius: radii.pill,
    backgroundColor: darkGoldTheme.dangerBg,
    borderWidth: 1,
    borderColor: darkGoldTheme.dangerBorder,
  },
  deleteText: {
    color: darkGoldTheme.danger,
    fontSize: 15,
    fontWeight: "700",
  },
});
