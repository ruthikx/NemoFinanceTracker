import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { darkGoldTheme } from "../../src/theme/theme";

export default function OnboardingLayout() {
  return (
    <>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: darkGoldTheme.bg },
          animation: "fade",
        }}
      />
    </>
  );
}
