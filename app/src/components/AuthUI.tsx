import { useEffect, useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type KeyboardTypeOptions,
  type ReturnKeyTypeOptions,
  type TextInputProps,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import Svg, {
  Circle,
  Defs,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from "react-native-svg";
import { darkGoldTheme, radii, spacing } from "../theme/theme";

const nemoLogo = require("../../assets/nemo-logo.png");

type IconName = "mail" | "lock" | "user" | "eye" | "eyeOff" | "pie" | "spark" | "alert";

function AuthIcon({ name, color, size = 18 }: { name: IconName; color: string; size?: number }) {
  switch (name) {
    case "mail":
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Rect x="3" y="5" width="18" height="14" rx="3" stroke={color} strokeWidth={1.8} />
          <Path d="M4.5 7.5L12 13L19.5 7.5" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      );
    case "lock":
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Rect x="5" y="11" width="14" height="9" rx="2.5" stroke={color} strokeWidth={1.8} />
          <Path d="M8 11V8a4 4 0 1 1 8 0v3" stroke={color} strokeWidth={1.8} strokeLinecap="round" />
        </Svg>
      );
    case "user":
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Circle cx="12" cy="8.5" r="3.5" stroke={color} strokeWidth={1.8} />
          <Path d="M5.5 19.5c1.4-3 3.8-4.5 6.5-4.5s5.1 1.5 6.5 4.5" stroke={color} strokeWidth={1.8} strokeLinecap="round" />
        </Svg>
      );
    case "eye":
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path
            d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z"
            stroke={color}
            strokeWidth={1.8}
            strokeLinejoin="round"
          />
          <Circle cx="12" cy="12" r="2.75" stroke={color} strokeWidth={1.8} />
        </Svg>
      );
    case "eyeOff":
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path
            d="M3 3l18 18M10.6 10.6a2.5 2.5 0 0 0 3.4 3.4M9.5 6.3A9.6 9.6 0 0 1 12 6c6 0 9.5 6 9.5 6a16.8 16.8 0 0 1-3.1 3.9M6.2 8.2C3.9 10 2.5 12 2.5 12s3.5 6 9.5 6c1.5 0 2.9-.3 4.1-.8"
            stroke={color}
            strokeWidth={1.8}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      );
    case "pie":
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path
            d="M21 12A9 9 0 1 1 12 3v9h9Z"
            stroke={color}
            strokeWidth={1.8}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <Path
            d="M14.5 3.4A9 9 0 0 1 20.6 9.5h-6.1V3.4Z"
            fill={color}
            opacity={0.85}
          />
        </Svg>
      );
    case "spark":
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Circle cx="12" cy="12" r="8" stroke={color} strokeWidth={1.8} />
          <Path
            d="M12 7.5v9M14.5 9.8c0-1-1.1-1.6-2.5-1.6s-2.4.7-2.4 1.6c0 1.2 1.2 1.6 2.5 1.9 1.3.3 2.5.7 2.5 2 0 1-1.1 1.7-2.6 1.7s-2.5-.6-2.6-1.6"
            stroke={color}
            strokeWidth={1.6}
            strokeLinecap="round"
          />
        </Svg>
      );
    case "alert":
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Circle cx="12" cy="12" r="9" stroke={color} strokeWidth={1.8} />
          <Path d="M12 8v4.5M12 16h.01" stroke={color} strokeWidth={2} strokeLinecap="round" />
        </Svg>
      );
  }
}

export function AuthScreenShell({ children }: { children: ReactNode }) {
  return (
    <View style={styles.root}>
      {/* Ambient dark-gold radial glows matching reference atmosphere */}
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Svg width="100%" height="100%" viewBox="0 0 400 860" preserveAspectRatio="xMidYMid slice">
          <Defs>
            <RadialGradient id="heroGlow" cx="50%" cy="21%" r="48%">
              <Stop offset="0%" stopColor="#D99B26" stopOpacity="0.44" />
              <Stop offset="38%" stopColor="#9E6A12" stopOpacity="0.22" />
              <Stop offset="75%" stopColor="#422B05" stopOpacity="0.06" />
              <Stop offset="100%" stopColor="#090806" stopOpacity="0" />
            </RadialGradient>
            <RadialGradient id="cardGlow" cx="50%" cy="66%" r="52%">
              <Stop offset="0%" stopColor="#C98D20" stopOpacity="0.22" />
              <Stop offset="55%" stopColor="#7A500B" stopOpacity="0.08" />
              <Stop offset="100%" stopColor="#090806" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Rect x="0" y="0" width="400" height="860" fill="#090806" />
          <Rect x="0" y="0" width="400" height="540" fill="url(#heroGlow)" />
          <Rect x="0" y="320" width="400" height="540" fill="url(#cardGlow)" />
        </Svg>
      </View>

      <SafeAreaView style={styles.safeArea}>
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          keyboardVerticalOffset={Platform.OS === "ios" ? 12 : 0}
        >
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {children}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

export function AuthHero({
  title = "Nemo",
  subtitle = "Smart money, smarter life",
}: {
  title?: string;
  subtitle?: string;
}) {
  const floatY = useSharedValue(0);
  const sideMotion = useSharedValue(0);

  useEffect(() => {
    floatY.value = withRepeat(
      withSequence(
        withTiming(-4, { duration: 1600, easing: Easing.inOut(Easing.ease) }),
        withTiming(2, { duration: 1600, easing: Easing.inOut(Easing.ease) }),
      ),
      -1,
      true,
    );

    sideMotion.value = withRepeat(
      withTiming(1, { duration: 2400, easing: Easing.inOut(Easing.ease) }),
      -1,
      true,
    );
  }, [floatY, sideMotion]);

  const mascotAnimated = useAnimatedStyle(() => ({
    transform: [{ translateY: floatY.value }],
  }));

  const leftTileAnimated = useAnimatedStyle(() => ({
    transform: [
      { rotate: `${-14 - sideMotion.value * 3}deg` },
      { translateY: 6 - sideMotion.value * 4 },
      { scale: 1 + sideMotion.value * 0.025 },
    ],
  }));

  const rightTileAnimated = useAnimatedStyle(() => ({
    transform: [
      { rotate: `${14 + sideMotion.value * 3}deg` },
      { translateY: 6 + sideMotion.value * 3 },
      { scale: 1 + sideMotion.value * 0.04 },
    ],
  }));

  return (
    <View style={styles.heroWrap}>
      <View style={styles.badgeCluster}>
        <Animated.View style={[styles.sideTile, leftTileAnimated]}>
          <AuthIcon name="pie" color={darkGoldTheme.goldBright} size={22} />
        </Animated.View>

        <Animated.View style={[styles.centerTile, mascotAnimated]}>
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.centerTileInnerGlow]} />
          <Image source={nemoLogo} style={styles.logoImage} resizeMode="contain" accessibilityLabel="Nemo logo" />
        </Animated.View>

        <Animated.View style={[styles.sideTile, rightTileAnimated]}>
          <AuthIcon name="spark" color={darkGoldTheme.goldBright} size={22} />
        </Animated.View>
      </View>

      <Text style={styles.brandTitle}>{title}</Text>
      <Text style={styles.brandSubtitle}>{subtitle}</Text>
    </View>
  );
}

export function AuthCard({ children }: { children: ReactNode }) {
  return (
    <View style={styles.card}>
      <View pointerEvents="none" style={styles.cardTopSheen} />
      {children}
    </View>
  );
}

export type AuthInputProps = {
  icon: "mail" | "lock" | "user";
  value: string;
  onChangeText: (text: string) => void;
  placeholder: string;
  isPassword?: boolean;
  keyboardType?: KeyboardTypeOptions;
  autoCapitalize?: TextInputProps["autoCapitalize"];
  autoComplete?: TextInputProps["autoComplete"];
  returnKeyType?: ReturnKeyTypeOptions;
  onSubmitEditing?: () => void;
  accessibilityLabel?: string;
};

export function AuthInput({
  icon,
  value,
  onChangeText,
  placeholder,
  isPassword = false,
  keyboardType,
  autoCapitalize = "none",
  autoComplete,
  returnKeyType,
  onSubmitEditing,
  accessibilityLabel,
}: AuthInputProps) {
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(isPassword);

  return (
    <View
      style={[
        styles.inputWrap,
        focused && styles.inputWrapFocused,
      ]}
    >
      <View style={styles.leadingIcon}>
        <AuthIcon
          name={icon}
          color={focused ? darkGoldTheme.goldBright : darkGoldTheme.textMuted}
          size={18}
        />
      </View>
      <TextInput
        accessibilityLabel={accessibilityLabel ?? placeholder}
        style={styles.input}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={darkGoldTheme.textMuted}
        selectionColor={darkGoldTheme.goldBright}
        secureTextEntry={isPassword ? hidden : false}
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize}
        autoComplete={autoComplete}
        autoCorrect={false}
        returnKeyType={returnKeyType}
        onSubmitEditing={onSubmitEditing}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
      />
      {isPassword ? (
        <Pressable
          onPress={() => setHidden((prev) => !prev)}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={hidden ? "Show password" : "Hide password"}
          style={styles.trailingButton}
        >
          <AuthIcon
            name={hidden ? "eyeOff" : "eye"}
            color={focused ? darkGoldTheme.textSecondary : darkGoldTheme.textMuted}
            size={18}
          />
        </Pressable>
      ) : null}
    </View>
  );
}

export function AuthError({ message }: { message: string }) {
  if (!message) return null;
  return (
    <View style={styles.errorBox} accessibilityLiveRegion="polite">
      <AuthIcon name="alert" color={darkGoldTheme.danger} size={16} />
      <Text style={styles.errorText}>{message}</Text>
    </View>
  );
}

export function GoldButton({
  label,
  onPress,
  loading = false,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
}) {
  const isDisabled = loading || disabled;

  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.goldButtonOuter,
        pressed && !isDisabled && styles.goldButtonPressed,
        isDisabled && styles.goldButtonDisabled,
      ]}
    >
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Svg width="100%" height="100%" preserveAspectRatio="none">
          <Defs>
            <LinearGradient id="goldBtnGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <Stop offset="0%" stopColor="#F3CD6D" />
              <Stop offset="52%" stopColor="#DBA535" />
              <Stop offset="100%" stopColor="#B87E16" />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" fill="url(#goldBtnGrad)" />
        </Svg>
      </View>
      <View pointerEvents="none" style={styles.goldButtonTopHighlight} />
      {loading ? (
        <ActivityIndicator color={darkGoldTheme.textOnGold} />
      ) : (
        <Text style={styles.goldButtonText}>{label}</Text>
      )}
    </Pressable>
  );
}

export function AuthFooter({
  prompt,
  actionLabel,
  onPress,
}: {
  prompt: string;
  actionLabel: string;
  onPress: () => void;
}) {
  return (
    <View style={styles.footer}>
      <Text style={styles.footerPrompt}>{prompt}</Text>
      <Pressable onPress={onPress} hitSlop={8} accessibilityRole="button">
        <Text style={styles.footerAction}>{actionLabel}</Text>
      </Pressable>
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
    flexGrow: 1,
    justifyContent: "space-between",
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xl,
    paddingBottom: spacing.lg,
  },
  heroWrap: {
    alignItems: "center",
    marginTop: spacing.sm,
    marginBottom: spacing.lg,
  },
  badgeCluster: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 16,
    marginBottom: spacing.md + 2,
  },
  sideTile: {
    width: 52,
    height: 52,
    borderRadius: 16,
    backgroundColor: darkGoldTheme.tileBg,
    borderWidth: 1,
    borderColor: darkGoldTheme.cardBorder,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.45,
    shadowRadius: 14,
    elevation: 6,
  },
  centerTile: {
    width: 92,
    height: 92,
    borderRadius: 26,
    backgroundColor: "rgba(32, 24, 10, 0.92)",
    borderWidth: 1.5,
    borderColor: darkGoldTheme.cardBorderStrong,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: darkGoldTheme.gold,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.45,
    shadowRadius: 22,
    elevation: 12,
    overflow: "hidden",
  },
  centerTileInnerGlow: {
    backgroundColor: "rgba(232, 184, 72, 0.10)",
  },
  logoImage: {
    width: 72,
    height: 72,
  },
  brandTitle: {
    color: darkGoldTheme.textPrimary,
    fontSize: 32,
    fontWeight: "800",
    letterSpacing: -0.6,
  },
  brandSubtitle: {
    color: darkGoldTheme.textSecondary,
    fontSize: 14,
    fontWeight: "500",
    marginTop: 4,
    textAlign: "center",
  },
  card: {
    width: "100%",
    maxWidth: 440,
    alignSelf: "center",
    backgroundColor: darkGoldTheme.card,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: darkGoldTheme.cardBorder,
    paddingHorizontal: 20,
    paddingVertical: 22,
    overflow: "hidden",
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 18 },
    shadowOpacity: 0.55,
    shadowRadius: 28,
    elevation: 14,
  },
  cardTopSheen: {
    position: "absolute",
    top: 0,
    left: 24,
    right: 24,
    height: 1,
    backgroundColor: "rgba(255, 226, 150, 0.22)",
  },
  inputWrap: {
    flexDirection: "row",
    alignItems: "center",
    height: 54,
    borderRadius: radii.md,
    backgroundColor: darkGoldTheme.inputBg,
    borderWidth: 1,
    borderColor: darkGoldTheme.inputBorder,
    paddingHorizontal: 14,
    marginBottom: 12,
  },
  inputWrapFocused: {
    borderColor: darkGoldTheme.inputFocusBorder,
    backgroundColor: "rgba(232, 188, 86, 0.08)",
  },
  leadingIcon: {
    marginRight: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  input: {
    flex: 1,
    color: darkGoldTheme.textPrimary,
    fontSize: 15,
    fontWeight: "500",
    paddingVertical: 0,
  },
  trailingButton: {
    marginLeft: 8,
    padding: 4,
  },
  errorBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: darkGoldTheme.dangerBg,
    borderColor: darkGoldTheme.dangerBorder,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 12,
  },
  errorText: {
    flex: 1,
    color: darkGoldTheme.danger,
    fontSize: 13,
    fontWeight: "600",
  },
  goldButtonOuter: {
    height: 54,
    borderRadius: radii.pill,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 6,
    shadowColor: darkGoldTheme.gold,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.36,
    shadowRadius: 18,
    elevation: 8,
  },
  goldButtonPressed: {
    transform: [{ scale: 0.985 }],
    opacity: 0.94,
  },
  goldButtonDisabled: {
    opacity: 0.65,
  },
  goldButtonTopHighlight: {
    position: "absolute",
    top: 0,
    left: 16,
    right: 16,
    height: 1,
    backgroundColor: "rgba(255, 246, 214, 0.55)",
  },
  goldButtonText: {
    color: darkGoldTheme.textOnGold,
    fontSize: 16,
    fontWeight: "800",
    letterSpacing: 0.2,
  },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingTop: spacing.lg,
    paddingBottom: spacing.xs,
  },
  footerPrompt: {
    color: darkGoldTheme.textSecondary,
    fontSize: 14,
    fontWeight: "500",
  },
  footerAction: {
    color: darkGoldTheme.goldBright,
    fontSize: 14,
    fontWeight: "700",
  },
});
