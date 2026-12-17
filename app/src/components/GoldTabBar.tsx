import { type ComponentProps, useEffect, useState } from "react";
import { Image, Keyboard, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { router, type Tabs } from "expo-router";
import { StatusBar } from "expo-status-bar";
import * as Haptics from "expo-haptics";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { darkGoldTheme } from "../theme/theme";
import { TabIcon, type TabIconName } from "./GoldIcons";

const nemoLogo = require("../../assets/nemo-logo.png");

type TabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>["tabBar"]>>[0];

const TAB_LABELS: Record<string, string> = {
  index: "Home",
  money: "Money",
  nemo: "Nemo",
  plan: "Plan",
  settings: "Settings",
};

export function GoldTabBar({ state, descriptors, emitter, navigateToTab, insets }: TabBarProps) {
  const [keyboardVisible, setKeyboardVisible] = useState(false);

  useEffect(() => {
    const showEvent = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvent = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const showSub = Keyboard.addListener(showEvent, () => setKeyboardVisible(true));
    const hideSub = Keyboard.addListener(hideEvent, () => setKeyboardVisible(false));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const activeRoute = state.routes[state.index];
  const activeName = activeRoute?.name ?? "index";
  const isDarkTab =
    activeName === "index" ||
    activeName === "money" ||
    activeName === "nemo" ||
    activeName === "plan" ||
    activeName === "settings";

  if (activeName === "settings" || keyboardVisible) {
    return <StatusBar style={isDarkTab ? "light" : "dark"} />;
  }

  const visibleRoutes = state.routes.filter((route) => route.name !== "settings");

  function handleQuickAdd() {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    router.navigate("/(tabs)/money");
  }

  return (
    <>
      <StatusBar style={isDarkTab ? "light" : "dark"} />
      <View
        pointerEvents="box-none"
        style={[
          styles.wrapper,
          { paddingBottom: Math.max(insets.bottom, 12) },
        ]}
      >
        {isDarkTab ? (
          <View pointerEvents="none" style={styles.bottomFade}>
            <Svg width="100%" height="100%" preserveAspectRatio="none">
              <Defs>
                <LinearGradient id="dockFade" x1="0%" y1="0%" x2="0%" y2="100%">
                  <Stop offset="0%" stopColor="#090806" stopOpacity="0" />
                  <Stop offset="45%" stopColor="#090806" stopOpacity="0.82" />
                  <Stop offset="100%" stopColor="#090806" stopOpacity="1" />
                </LinearGradient>
              </Defs>
              <Rect x="0" y="0" width="100%" height="100%" fill="url(#dockFade)" />
            </Svg>
          </View>
        ) : null}

        <View style={styles.row}>
          <View style={styles.pillDock}>
            <View pointerEvents="none" style={styles.pillTopSheen} />
            {visibleRoutes.map((route) => {
              const { options } = descriptors[route.key];
              const focused = activeRoute?.key === route.key;
              const label =
                typeof options.tabBarLabel === "string"
                  ? options.tabBarLabel
                  : options.title ?? TAB_LABELS[route.name] ?? route.name;

              function onPress() {
                const event = emitter.emit({
                  type: "tabPress",
                  target: route.key,
                  canPreventDefault: true,
                });
                if (!focused && !event.defaultPrevented) {
                  void Haptics.selectionAsync().catch(() => undefined);
                  navigateToTab(route.key);
                }
              }

              function onLongPress() {
                emitter.emit({
                  type: "tabLongPress",
                  target: route.key,
                });
              }

              const iconColor = focused ? darkGoldTheme.goldBright : "#8A7E69";

              return (
                <Pressable
                  key={route.key}
                  onPress={onPress}
                  onLongPress={onLongPress}
                  accessibilityRole="tab"
                  accessibilityState={focused ? { selected: true } : {}}
                  accessibilityLabel={options.tabBarAccessibilityLabel ?? label}
                  style={({ pressed }) => [
                    styles.tabButton,
                    focused && styles.tabButtonActive,
                    pressed && styles.tabButtonPressed,
                  ]}
                >
                  {route.name === "nemo" ? (
                    <View style={[styles.nemoMiniRing, focused && styles.nemoMiniRingActive]}>
                      <Image
                        source={nemoLogo}
                        style={[styles.nemoMiniLogo, !focused && styles.nemoMiniLogoMuted]}
                        resizeMode="contain"
                      />
                    </View>
                  ) : (
                    <TabIcon
                      name={(route.name as TabIconName) ?? "index"}
                      color={iconColor}
                      size={20}
                      focused={focused}
                    />
                  )}
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.tabLabel,
                      focused ? styles.tabLabelActive : styles.tabLabelInactive,
                    ]}
                  >
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Pressable
            onPress={handleQuickAdd}
            accessibilityRole="button"
            accessibilityLabel="Add transaction"
            style={({ pressed }) => [
              styles.fab,
              pressed && styles.fabPressed,
            ]}
          >
            <View pointerEvents="none" style={StyleSheet.absoluteFill}>
              <Svg width="100%" height="100%" preserveAspectRatio="none">
                <Defs>
                  <LinearGradient id="fabGold" x1="0%" y1="0%" x2="100%" y2="100%">
                    <Stop offset="0%" stopColor="#F5D276" />
                    <Stop offset="55%" stopColor="#DDA635" />
                    <Stop offset="100%" stopColor="#B87E16" />
                  </LinearGradient>
                </Defs>
                <Rect x="0" y="0" width="100%" height="100%" fill="url(#fabGold)" />
              </Svg>
            </View>
            <View pointerEvents="none" style={styles.fabHighlight} />
            <TabIcon name="plus" color={darkGoldTheme.textOnGold} size={24} />
          </Pressable>
        </View>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 16,
    paddingTop: 14,
  },
  bottomFade: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: 112,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  pillDock: {
    flex: 1,
    height: 62,
    borderRadius: 31,
    backgroundColor: "rgba(17, 14, 8, 0.96)",
    borderWidth: 1,
    borderColor: "rgba(218, 168, 66, 0.24)",
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 6,
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.55,
    shadowRadius: 20,
    elevation: 14,
    overflow: "hidden",
  },
  pillTopSheen: {
    position: "absolute",
    top: 0,
    left: 24,
    right: 24,
    height: 1,
    backgroundColor: "rgba(255, 226, 150, 0.16)",
  },
  tabButton: {
    flex: 1,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    borderWidth: 1,
    borderColor: "transparent",
  },
  tabButtonActive: {
    backgroundColor: "rgba(232, 188, 86, 0.15)",
    borderColor: "rgba(232, 188, 86, 0.28)",
  },
  tabButtonPressed: {
    opacity: 0.78,
  },
  tabLabel: {
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 0.1,
  },
  tabLabelActive: {
    color: darkGoldTheme.goldBright,
  },
  tabLabelInactive: {
    color: "#8A7E69",
  },
  nemoMiniRing: {
    width: 23,
    height: 23,
    borderRadius: 11.5,
    alignItems: "center",
    justifyContent: "center",
  },
  nemoMiniRingActive: {
    backgroundColor: "rgba(236, 194, 90, 0.18)",
  },
  nemoMiniLogo: {
    width: 21,
    height: 21,
  },
  nemoMiniLogoMuted: {
    opacity: 0.72,
  },
  fab: {
    width: 56,
    height: 56,
    borderRadius: 28,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: darkGoldTheme.gold,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.45,
    shadowRadius: 18,
    elevation: 12,
  },
  fabPressed: {
    transform: [{ scale: 0.94 }],
    opacity: 0.92,
  },
  fabHighlight: {
    position: "absolute",
    top: 1,
    left: 14,
    right: 14,
    height: 1,
    backgroundColor: "rgba(255, 246, 214, 0.65)",
  },
});
