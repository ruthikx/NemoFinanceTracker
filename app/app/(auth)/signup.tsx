import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { apiRequest } from "../../src/api/client";
import { type OnboardingState, useSession } from "../../src/store/session";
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

export default function SignupScreen() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const setSession = useSession((state) => state.setSession);

  const passwordReady = password.length >= 8;

  async function submit() {
    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();

    if (!cleanName) {
      setError("Please enter your name.");
      return;
    }
    if (!cleanEmail) {
      setError("Please enter your email address.");
      return;
    }
    if (!passwordReady) {
      setError("Password must be at least 8 characters.");
      return;
    }

    setLoading(true);
    setError("");
    try {
      const result = await apiRequest<{
        accessToken: string;
        refreshToken: string;
        user: { id: string; name: string; email: string; onboarding?: OnboardingState };
      }>("/auth/signup", {
        method: "POST",
        body: { name: cleanName, email: cleanEmail, password },
      });
      await setSession(result.accessToken, result.refreshToken, {
        ...result.user,
        onboarding: result.user.onboarding ?? { status: "not_started", step: "about" },
      });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Signup failed");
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
            <Text style={styles.cardTitle}>Create your account</Text>
            <Text style={styles.cardSubtitle}>Get started in under a minute</Text>
          </View>

          <AuthInput
            icon="user"
            accessibilityLabel="Name"
            value={name}
            onChangeText={setName}
            placeholder="Full name"
            autoCapitalize="words"
            autoComplete="name"
            returnKeyType="next"
          />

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
            placeholder="Password (8+ characters)"
            isPassword
            autoComplete="new-password"
            returnKeyType="done"
            onSubmitEditing={submit}
          />

          <View style={styles.hintRow}>
            <View style={[styles.hintDot, passwordReady && styles.hintDotReady]} />
            <Text style={[styles.hintText, passwordReady && styles.hintTextReady]}>
              At least 8 characters
            </Text>
          </View>

          <AuthError message={error} />

          <GoldButton label="Create Account" onPress={submit} loading={loading} />
        </AuthCard>
      </View>

      <AuthFooter
        prompt="Already have an account?"
        actionLabel="Sign in"
        onPress={() => router.push("/(auth)/login")}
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
  hintRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 12,
    paddingHorizontal: 4,
  },
  hintDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: darkGoldTheme.textMuted,
  },
  hintDotReady: {
    backgroundColor: darkGoldTheme.goldBright,
  },
  hintText: {
    color: darkGoldTheme.textMuted,
    fontSize: 12,
    fontWeight: "500",
  },
  hintTextReady: {
    color: darkGoldTheme.goldBright,
  },
});
