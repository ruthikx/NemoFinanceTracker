import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { apiRequest } from "../../src/api/client";
import { useSession } from "../../src/store/session";
import {
  AuthCard,
  AuthError,
  AuthFooter,
  AuthHero,
  AuthInput,
  AuthScreenShell,
  GoldButton,
} from "../../src/components/AuthUI";
import { darkGoldTheme, spacing } from "../../src/theme/theme";

export default function LoginScreen() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const setSession = useSession((state) => state.setSession);

  async function submit() {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) {
      setError("Please enter both your email and password.");
      return;
    }

    setLoading(true);
    setError("");
    try {
      const result = await apiRequest<{
        accessToken: string;
        refreshToken: string;
        user: { id: string; name: string; email: string; onboarding?: { status?: string } };
      }>("/auth/login", {
        method: "POST",
        body: { email: cleanEmail, password },
      });
      await setSession(result.accessToken, result.refreshToken, result.user);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Login failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthScreenShell>
      <View style={styles.main}>
        <AuthHero title="Nemo" subtitle="Smart money, smarter life" />

        <AuthCard>
          <View style={styles.cardHeader}>
            <Text style={styles.cardTitle}>Welcome back</Text>
            <Text style={styles.cardSubtitle}>Sign in to continue your financial journey</Text>
          </View>

          <AuthInput
            icon="mail"
            accessibilityLabel="Email"
            value={email}
            onChangeText={setEmail}
            placeholder="Email address"
            keyboardType="email-address"
            autoComplete="email"
            returnKeyType="next"
          />

          <AuthInput
            icon="lock"
            accessibilityLabel="Password"
            value={password}
            onChangeText={setPassword}
            placeholder="Password"
            isPassword
            autoComplete="password"
            returnKeyType="done"
            onSubmitEditing={submit}
          />

          <AuthError message={error} />

          <GoldButton label="Sign In" onPress={submit} loading={loading} />
        </AuthCard>
      </View>

      <AuthFooter
        prompt="Don't have an account?"
        actionLabel="Sign up free"
        onPress={() => router.push("/(auth)/signup")}
      />
    </AuthScreenShell>
  );
}

const styles = StyleSheet.create({
  main: {
    flex: 1,
    justifyContent: "center",
  },
  cardHeader: {
    marginBottom: spacing.md,
  },
  cardTitle: {
    color: darkGoldTheme.textPrimary,
    fontSize: 20,
    fontWeight: "700",
    letterSpacing: -0.3,
  },
  cardSubtitle: {
    color: darkGoldTheme.textMuted,
    fontSize: 13,
    fontWeight: "500",
    marginTop: 3,
  },
});
