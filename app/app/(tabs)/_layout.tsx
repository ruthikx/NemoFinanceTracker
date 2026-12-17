import { Tabs } from "expo-router";
import { GoldTabBar } from "../../src/components/GoldTabBar";

export default function TabLayout() {
  return (
    <Tabs
      tabBar={(props) => <GoldTabBar {...props} />}
      screenOptions={{
        headerShown: false,
      }}
    >
      <Tabs.Screen name="index" options={{ title: "Home" }} />
      <Tabs.Screen name="money" options={{ title: "Money" }} />
      <Tabs.Screen name="nemo" options={{ title: "Nemo" }} />
      <Tabs.Screen name="plan" options={{ title: "Plan" }} />
      <Tabs.Screen name="settings" options={{ title: "Settings", href: null }} />
    </Tabs>
  );
}
