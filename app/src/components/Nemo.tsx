import { useEffect } from "react";
import { Image, StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { darkGoldTheme } from "../theme/theme";

const nemoLogo = require("../../assets/nemo-logo.png");

export type NemoMood = "idle" | "thinking" | "speaking" | "happy" | "concerned" | "celebrate";

export function Nemo({ mood = "idle", size = 96 }: { mood?: NemoMood; size?: number }) {
  const y = useSharedValue(0);
  const scale = useSharedValue(1);

  useEffect(() => {
    y.value = withRepeat(
      withSequence(
        withTiming(-4, { duration: 1300, easing: Easing.inOut(Easing.ease) }),
        withTiming(2, { duration: 1300, easing: Easing.inOut(Easing.ease) }),
      ),
      -1,
      true,
    );

    if (mood === "celebrate") {
      scale.value = withRepeat(
        withSequence(withTiming(1.1, { duration: 240 }), withTiming(1, { duration: 240 })),
        4,
        true,
      );
    } else if (mood === "thinking") {
      scale.value = withRepeat(
        withSequence(withTiming(1.06, { duration: 600 }), withTiming(0.97, { duration: 600 })),
        -1,
        true,
      );
    } else if (mood === "concerned") {
      scale.value = withTiming(0.95);
    } else {
      scale.value = withTiming(1);
    }
  }, [mood, y, scale]);

  const animated = useAnimatedStyle(() => ({
    transform: [{ translateY: y.value }, { scale: scale.value }],
  }));

  const borderColor =
    mood === "concerned"
      ? "rgba(255, 122, 102, 0.50)"
      : mood === "thinking"
        ? darkGoldTheme.goldBright
        : darkGoldTheme.cardBorderStrong;

  return (
    <Animated.View
      style={[
        styles.wrap,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          borderColor,
        },
        animated,
      ]}
    >
      <View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          {
            borderRadius: size / 2,
            backgroundColor:
              mood === "concerned"
                ? "rgba(255, 122, 102, 0.08)"
                : "rgba(232, 188, 86, 0.10)",
          },
        ]}
      />
      <Image
        source={nemoLogo}
        style={{ width: size * 0.78, height: size * 0.78 }}
        resizeMode="contain"
        accessibilityLabel="Nemo mascot"
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(28, 22, 11, 0.94)",
    borderWidth: 1.5,
    shadowColor: darkGoldTheme.gold,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.36,
    shadowRadius: 18,
    elevation: 10,
  },
});
