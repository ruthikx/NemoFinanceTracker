import { useEffect } from "react";
import { router, Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useSession } from "../../src/store/session";
import { darkGoldTheme } from "../../src/theme/theme";

export const unstable_settings = {
  initialRouteName: "login",
};

export default function AuthLayout() {
  const authEntry = useSession((state) => state.authEntry);
  const consumeAuthEntry = useSession((state) => state.consumeAuthEntry);

  useEffect(() => {
    if (authEntry === "signup") {
      consumeAuthEntry();
      router.replace("/(auth)/signup");
    }
  }, [authEntry, consumeAuthEntry]);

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
