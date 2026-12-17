import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg";
import { apiRequest } from "../../src/api/client";
import {
  pickPdfAsset,
  pollStatementUntilDone,
  statementErrorMessage,
  uploadPdfStatement,
} from "../../src/api/statements";
import { AuthError, GoldButton } from "../../src/components/AuthUI";
import { TabIcon } from "../../src/components/GoldIcons";
import { Nemo } from "../../src/components/Nemo";
import { useSession } from "../../src/store/session";
import { darkGoldTheme, radii, spacing } from "../../src/theme/theme";

const STEPS = ["basics", "spending", "goals"] as const;

const STEP_MAP: Record<string, number> = {
  about: 0,
  income: 0,
  basics: 0,
  expenses: 1,
  commitments: 1,
  challenges: 1,
  spending: 1,
  goals: 2,
  statement: 2,
  summary: 2,
};

const AGE_RANGES = ["18–24", "25–34", "35–44", "45+"];
const EMPLOYMENT_OPTIONS = ["Salaried", "Freelance", "Business", "Student"];
const INCOME_PRESETS = [25000, 50000, 75000, 100000];
const CHALLENGE_OPTIONS = [
  "Impulse spending",
  "Takeout & dining",
  "Subscriptions",
  "Loan / EMIs",
  "Irregular income",
  "Saving consistently",
];
const GOAL_PRESETS = ["Emergency Fund", "Travel", "Gadget", "Debt Free", "Home"];

function parseNumeric(raw: string): number | null {
  const cleaned = raw.replace(/,/g, "").trim();
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) && num >= 0 ? num : null;
}

function formatINR(value: number) {
  const abs = Math.abs(Math.round(value)).toLocaleString("en-IN");
  return value < 0 ? `-₹${abs}` : `₹${abs}`;
}

export default function OnboardingScreen() {
  const token = useSession((state) => state.accessToken);
  const updateUser = useSession((state) => state.updateUser);
  const [stepIndex, setStepIndex] = useState(0);

  // Step 1: Profile & Income
  const [income, setIncome] = useState("");
  const [ageRange, setAgeRange] = useState("");
  const [employmentStatus, setEmploymentStatus] = useState("");
  const [occupation, setOccupation] = useState("");

  // Step 2: Monthly Baseline & Challenges
  const [rent, setRent] = useState("");
  const [food, setFood] = useState("");
  const [transport, setTransport] = useState("");
  const [debt, setDebt] = useState("");
  const [challenges, setChallenges] = useState<string[]>([]);

  // Step 3: Goals & Optional Statement
  const [goal, setGoal] = useState("");
  const [goalAmount, setGoalAmount] = useState("");
  const [savings, setSavings] = useState("");
  const [uploadedFileName, setUploadedFileName] = useState("");

  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (!token) return;
    apiRequest<{
      onboarding?: { status?: string; step?: string };
      profile?: {
        ageRange?: string;
        employmentStatus?: string;
        occupation?: string;
        estimates?: Array<{ category: string; amount: number }>;
        currentSavings?: number;
        totalDebt?: number;
        goals?: string[];
        challenges?: string[];
      };
    }>("/onboarding", { token })
      .then((result) => {
        if (result.onboarding?.status === "complete") {
          void updateUser({ onboarding: result.onboarding });
          return;
        }
        const mapped = STEP_MAP[result.onboarding?.step ?? "basics"];
        if (mapped !== undefined) setStepIndex(mapped);
        const p = result.profile;
        if (!p) return;
        setAgeRange(p.ageRange ?? "");
        setEmploymentStatus(p.employmentStatus ?? "");
        setOccupation(p.occupation ?? "");
        if (typeof p.totalDebt === "number" && p.totalDebt > 0) setDebt(String(p.totalDebt));
        if (typeof p.currentSavings === "number" && p.currentSavings > 0) {
          setSavings(String(p.currentSavings));
        }
        if (p.challenges?.length) setChallenges(p.challenges);
        if (p.goals?.[0]) setGoal(p.goals[0]);
        p.estimates?.forEach((est) => {
          if (est.category === "housing" && est.amount > 0) setRent(String(est.amount));
          if (est.category === "food" && est.amount > 0) setFood(String(est.amount));
          if (est.category === "transport" && est.amount > 0) setTransport(String(est.amount));
        });
      })
      .catch(() => {
        // Non-fatal: user can proceed cleanly from step 1
      });
  }, [token, updateUser]);

  const parsedIncome = parseNumeric(income) ?? 0;
  const parsedExpenses = useMemo(
    () =>
      (parseNumeric(rent) ?? 0) +
      (parseNumeric(food) ?? 0) +
      (parseNumeric(transport) ?? 0),
    [rent, food, transport],
  );
  const estimatedSafeToSpend = parsedIncome - parsedExpenses;

  function toggleChallenge(item: string) {
    setChallenges((prev) =>
      prev.includes(item) ? prev.filter((c) => c !== item) : [...prev, item],
    );
  }

  async function uploadStatement() {
    if (!token || uploading) return;
    setError("");
    setNotice("");
    try {
      const asset = await pickPdfAsset();
      if (!asset) return;
      setUploading(true);
      setNotice("Uploading and reading PDF statement...");
      const { statementId } = await uploadPdfStatement(asset, token);
      const statement = await pollStatementUntilDone(statementId, token);
      if (statement.status === "failed") {
        setNotice("");
        setError(statementErrorMessage(statement.errorCode));
        return;
      }
      setUploadedFileName(asset.name);
      if (statement.status === "review" || statement.status === "confirmed") {
        setNotice(
          `Extracted ${statement.extracted.length} transactions! Review & confirm them in Money.`,
        );
      } else {
        setNotice("Statement uploaded and still processing. Check the Money tab shortly.");
      }
    } catch (reason) {
      setNotice("");
      setError(reason instanceof Error ? reason.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  }

  async function skipAll() {
    if (!token || loading) return;
    setLoading(true);
    setError("");
    try {
      await apiRequest("/onboarding/complete", { method: "POST", token });
      await updateUser({ onboarding: { status: "complete" } });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not skip onboarding");
    } finally {
      setLoading(false);
    }
  }

  async function saveAndContinue() {
    if (!token || loading) return;
    const step = STEPS[stepIndex];
    setError("");
    setNotice("");

    let body: Record<string, unknown> = {};

    if (step === "basics") {
      const inc = parseNumeric(income);
      if (inc === null) {
        setError("Enter your monthly income (or tap a preset above).");
        return;
      }
      body = {
        incomeAmount: inc,
        ageRange: ageRange.trim(),
        employmentStatus: employmentStatus.trim(),
        occupation: occupation.trim(),
      };
    }

    if (step === "spending") {
      const r = rent.trim() === "" ? 0 : parseNumeric(rent);
      const f = food.trim() === "" ? 0 : parseNumeric(food);
      const t = transport.trim() === "" ? 0 : parseNumeric(transport);
      const d = debt.trim() === "" ? 0 : parseNumeric(debt);
      if (r === null || f === null || t === null || d === null) {
        setError("Please enter valid non-negative numbers.");
        return;
      }
      body = {
        estimates: [
          { category: "housing", amount: r },
          { category: "food", amount: f },
          { category: "transport", amount: t },
        ],
        totalDebt: d,
        challenges,
      };
    }

    if (step === "goals") {
      const target = goalAmount.trim() === "" ? null : parseNumeric(goalAmount);
      const saved = savings.trim() === "" ? 0 : parseNumeric(savings);
      if ((goalAmount.trim() !== "" && target === null) || saved === null) {
        setError("Please enter valid non-negative goal amounts.");
        return;
      }
      body = {
        goals: goal.trim() ? [goal.trim()] : [],
        currentSavings: saved,
      };
    }

    setLoading(true);
    try {
      if (step === "goals" && goal.trim()) {
        const target = parseNumeric(goalAmount);
        const saved = parseNumeric(savings) ?? 0;
        if (target !== null && target > 0) {
          const targetDate = new Date();
          targetDate.setMonth(targetDate.getMonth() + 6);
          await apiRequest("/goals", {
            method: "POST",
            token,
            body: {
              title: goal.trim(),
              targetAmount: target,
              savedAmount: saved,
              targetDate: targetDate.toISOString(),
              monthlyContribution: 0,
            },
          });
        }
      }

      await apiRequest(`/onboarding/${step}`, { method: "PUT", token, body });

      if (stepIndex === STEPS.length - 1) {
        await apiRequest("/onboarding/complete", { method: "POST", token });
        await updateUser({ onboarding: { status: "complete" } });
      } else {
        setStepIndex((value) => value + 1);
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save this step.");
    } finally {
      setLoading(false);
    }
  }

  const stepMeta = [
    {
      title: "Quick profile & income",
      subtitle: "Takes under 30 seconds. Tap presets or enter your numbers.",
    },
    {
      title: "Monthly baseline",
      subtitle: "Rough estimates help Nemo calculate your safe-to-spend.",
    },
    {
      title: "Goals & wrap up",
      subtitle: "Optionally set a savings target or import a statement.",
    },
  ][stepIndex];

  const progressPct = ((stepIndex + 1) / STEPS.length) * 100;

  return (
    <View style={styles.root}>
      {/* Ambient dark-gold radial backdrop */}
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Svg width="100%" height="100%" viewBox="0 0 400 860" preserveAspectRatio="xMidYMid slice">
          <Defs>
            <RadialGradient id="onboardGlow" cx="50%" cy="16%" r="54%">
              <Stop offset="0%" stopColor="#D99B26" stopOpacity="0.38" />
              <Stop offset="45%" stopColor="#8F5E0F" stopOpacity="0.16" />
              <Stop offset="100%" stopColor="#090806" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Rect x="0" y="0" width="400" height="860" fill="#090806" />
          <Rect x="0" y="0" width="400" height="540" fill="url(#onboardGlow)" />
        </Svg>
      </View>

      <SafeAreaView style={styles.safeArea}>
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
          {/* Top Navigation & Progress */}
          <View style={styles.topBar}>
            {stepIndex > 0 ? (
              <Pressable
                onPress={() => {
                  setError("");
                  setNotice("");
                  setStepIndex((v) => Math.max(0, v - 1));
                }}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Back"
                style={styles.backBtn}
              >
                <TabIcon name="back" color={darkGoldTheme.textPrimary} size={19} />
              </Pressable>
            ) : (
              <Nemo size={38} mood="happy" />
            )}

            <View style={styles.progressCenter}>
              <Text style={styles.stepCounter}>
                Step {stepIndex + 1} of {STEPS.length}
              </Text>
              <View style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: `${progressPct}%` }]} />
              </View>
            </View>

            <Pressable onPress={skipAll} disabled={loading} hitSlop={8}>
              <Text style={styles.skipText}>Skip</Text>
            </Pressable>
          </View>

          <ScrollView
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <Text style={styles.title}>{stepMeta.title}</Text>
            <Text style={styles.subtitle}>{stepMeta.subtitle}</Text>

            {stepIndex === 0 ? (
              <>
                <View style={styles.card}>
                  <Text style={styles.cardLabel}>Monthly take-home income (₹)</Text>
                  <View style={styles.amountRow}>
                    <Text style={styles.currencyPrefix}>₹</Text>
                    <TextInput
                      accessibilityLabel="Monthly income"
                      style={styles.heroInput}
                      value={income}
                      onChangeText={setIncome}
                      keyboardType="numeric"
                      placeholder="50,000"
                      placeholderTextColor="rgba(250, 246, 237, 0.25)"
                      selectionColor={darkGoldTheme.goldBright}
                    />
                  </View>
                  <View style={styles.chipWrap}>
                    {INCOME_PRESETS.map((preset) => {
                      const active = parseNumeric(income) === preset;
                      return (
                        <Pressable
                          key={preset}
                          onPress={() => setIncome(String(preset))}
                          style={[styles.chip, active && styles.chipActive]}
                        >
                          <Text style={[styles.chipText, active && styles.chipTextActive]}>
                            {formatINR(preset)}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>

                <View style={styles.card}>
                  <Text style={styles.cardLabel}>Age range (optional)</Text>
                  <View style={[styles.chipWrap, styles.sectionGap]}>
                    {AGE_RANGES.map((item) => {
                      const active = ageRange === item;
                      return (
                        <Pressable
                          key={item}
                          onPress={() => setAgeRange(active ? "" : item)}
                          style={[styles.chip, active && styles.chipActive]}
                        >
                          <Text style={[styles.chipText, active && styles.chipTextActive]}>
                            {item}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>

                  <Text style={styles.cardLabel}>Work type (optional)</Text>
                  <View style={[styles.chipWrap, styles.sectionGap]}>
                    {EMPLOYMENT_OPTIONS.map((item) => {
                      const active = employmentStatus === item;
                      return (
                        <Pressable
                          key={item}
                          onPress={() => setEmploymentStatus(active ? "" : item)}
                          style={[styles.chip, active && styles.chipActive]}
                        >
                          <Text style={[styles.chipText, active && styles.chipTextActive]}>
                            {item}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>

                  <Text style={styles.cardLabel}>Occupation (optional)</Text>
                  <TextInput
                    accessibilityLabel="Occupation"
                    style={styles.input}
                    value={occupation}
                    onChangeText={setOccupation}
                    placeholder="e.g. Software Engineer, Student"
                    placeholderTextColor={darkGoldTheme.textMuted}
                    selectionColor={darkGoldTheme.goldBright}
                  />
                </View>
              </>
            ) : null}

            {stepIndex === 1 ? (
              <>
                <View style={styles.card}>
                  <Text style={styles.cardLabel}>Estimated monthly costs (leave blank if ₹0)</Text>
                  <View style={styles.gridRow}>
                    <View style={styles.gridItem}>
                      <Text style={styles.miniLabelb}>Housing / Rent</Text>
                      <TextInput
                        accessibilityLabel="Monthly rent"
                        style={styles.input}
                        value={rent}
                        onChangeText={setRent}
                        keyboardType="numeric"
                        placeholder="₹ 0"
                        placeholderTextColor={darkGoldTheme.textMuted}
                        selectionColor={darkGoldTheme.goldBright}
                      />
                    </View>
                    <View style={styles.gridItem}>
                      <Text style={styles.miniLabelb}>Food & Groceries</Text>
                      <TextInput
                        accessibilityLabel="Monthly food"
                        style={styles.input}
                        value={food}
                        onChangeText={setFood}
                        keyboardType="numeric"
                        placeholder="₹ 0"
                        placeholderTextColor={darkGoldTheme.textMuted}
                        selectionColor={darkGoldTheme.goldBright}
                      />
                    </View>
                  </View>

                  <View style={styles.gridRow}>
                    <View style={styles.gridItem}>
                      <Text style={styles.miniLabelb}>Transport</Text>
                      <TextInput
                        accessibilityLabel="Monthly transport"
                        style={styles.input}
                        value={transport}
                        onChangeText={setTransport}
                        keyboardType="numeric"
                        placeholder="₹ 0"
                        placeholderTextColor={darkGoldTheme.textMuted}
                        selectionColor={darkGoldTheme.goldBright}
                      />
                    </View>
                    <View style={styles.gridItem}>
                      <Text style={styles.miniLabelb}>Total Debt / Loans</Text>
                      <TextInput
                        accessibilityLabel="Total debt"
                        style={styles.input}
                        value={debt}
                        onChangeText={setDebt}
                        keyboardType="numeric"
                        placeholder="₹ 0"
                        placeholderTextColor={darkGoldTheme.textMuted}
                        selectionColor={darkGoldTheme.goldBright}
                      />
                    </View>
                  </View>

                  {parsedIncome > 0 ? (
                    <View style={styles.previewPill}>
                      <Text style={styles.previewLabel}>Estimated safe-to-spend</Text>
                      <Text
                        style={[
                          styles.previewValue,
                          estimatedSafeToSpend < 0 && { color: darkGoldTheme.danger },
                        ]}
                      >
                        {formatINR(estimatedSafeToSpend)}
                      </Text>
                    </View>
                  ) : null}
                </View>

                <View style={styles.card}>
                  <Text style={styles.cardLabel}>What should Nemo help watch? (optional)</Text>
                  <View style={styles.chipWrap}>
                    {CHALLENGE_OPTIONS.map((item) => {
                      const active = challenges.includes(item);
                      return (
                        <Pressable
                          key={item}
                          onPress={() => toggleChallenge(item)}
                          style={[styles.chip, active && styles.chipActive]}
                        >
                          <Text style={[styles.chipText, active && styles.chipTextActive]}>
                            {item}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              </>
            ) : null}

            {stepIndex === 2 ? (
              <>
                <View style={styles.card}>
                  <Text style={styles.cardLabel}>Pick or name a savings goal (optional)</Text>
                  <View style={[styles.chipWrap, styles.sectionGap]}>
                    {GOAL_PRESETS.map((preset) => {
                      const active = goal === preset;
                      return (
                        <Pressable
                          key={preset}
                          onPress={() => setGoal(active ? "" : preset)}
                          style={[styles.chip, active && styles.chipActive]}
                        >
                          <Text style={[styles.chipText, active && styles.chipTextActive]}>
                            {preset}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>

                  <TextInput
                    accessibilityLabel="Savings goal name"
                    style={styles.input}
                    value={goal}
                    onChangeText={setGoal}
                    placeholder="Or type a custom goal..."
                    placeholderTextColor={darkGoldTheme.textMuted}
                    selectionColor={darkGoldTheme.goldBright}
                  />

                  <View style={styles.gridRow}>
                    <View style={styles.gridItem}>
                      <Text style={styles.miniLabelb}>Target amount (₹)</Text>
                      <TextInput
                        accessibilityLabel="Goal target amount"
                        style={styles.input}
                        value={goalAmount}
                        onChangeText={setGoalAmount}
                        keyboardType="numeric"
                        placeholder="₹ 50,000"
                        placeholderTextColor={darkGoldTheme.textMuted}
                        selectionColor={darkGoldTheme.goldBright}
                      />
                    </View>
                    <View style={styles.gridItem}>
                      <Text style={styles.miniLabelb}>Saved so far (₹)</Text>
                      <TextInput
                        accessibilityLabel="Currently saved"
                        style={styles.input}
                        value={savings}
                        onChangeText={setSavings}
                        keyboardType="numeric"
                        placeholder="₹ 0"
                        placeholderTextColor={darkGoldTheme.textMuted}
                        selectionColor={darkGoldTheme.goldBright}
                      />
                    </View>
                  </View>
                </View>

                <View style={styles.card}>
                  <Text style={styles.cardLabel}>Bank statement import (optional)</Text>
                  <Text style={styles.helperText}>
                    Upload a PDF statement to auto-extract transactions, or skip and log manually later.
                  </Text>
                  <Pressable
                    onPress={uploadStatement}
                    disabled={uploading}
                    style={({ pressed }) => [
                      styles.uploadBox,
                      pressed && { opacity: 0.82 },
                    ]}
                  >
                    {uploading ? (
                      <ActivityIndicator color={darkGoldTheme.goldBright} />
                    ) : (
                      <Text style={styles.uploadText}>
                        {uploadedFileName
                          ? `Uploaded: ${uploadedFileName}`
                          : "+ Upload PDF Statement"}
                      </Text>
                    )}
                  </Pressable>
                </View>

                <View style={styles.summaryStrip}>
                  <View style={styles.summaryCol}>
                    <Text style={styles.summaryLabel}>Income</Text>
                    <Text style={styles.summaryValue}>{formatINR(parsedIncome)}</Text>
                  </View>
                  <View style={styles.summaryCol}>
                    <Text style={styles.summaryLabel}>Est. Costs</Text>
                    <Text style={styles.summaryValue}>{formatINR(parsedExpenses)}</Text>
                  </View>
                  <View style={styles.summaryCol}>
                    <Text style={styles.summaryLabel}>Goal</Text>
                    <Text style={styles.summaryValue} numberOfLines={1}>
                      {goal.trim() || "Optional"}
                    </Text>
                  </View>
                </View>
              </>
            ) : null}

            <AuthError message={error} />

            {notice ? (
              <View style={styles.noticeBox}>
                <Text style={styles.noticeText}>{notice}</Text>
              </View>
            ) : null}

            <GoldButton
              label={stepIndex === STEPS.length - 1 ? "Finish & Open Nemo" : "Continue"}
              onPress={saveAndContinue}
              loading={loading}
            />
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
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xs,
    paddingBottom: spacing.sm,
    gap: 12,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "rgba(28, 22, 11, 0.92)",
    borderWidth: 1,
    borderColor: darkGoldTheme.cardBorder,
    alignItems: "center",
    justifyContent: "center",
  },
  progressCenter: {
    flex: 1,
    alignItems: "center",
    gap: 6,
  },
  stepCounter: {
    color: darkGoldTheme.goldBright,
    fontSize: 12,
    fontWeight: "700",
  },
  progressTrack: {
    width: "100%",
    maxWidth: 180,
    height: 5,
    borderRadius: 999,
    backgroundColor: "rgba(255, 248, 228, 0.10)",
    overflow: "hidden",
  },
  progressFill: {
    height: 5,
    borderRadius: 999,
    backgroundColor: darkGoldTheme.goldBright,
  },
  skipText: {
    color: darkGoldTheme.textSecondary,
    fontSize: 14,
    fontWeight: "700",
    paddingHorizontal: 4,
  },
  scrollContent: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xl,
  },
  title: {
    color: darkGoldTheme.textPrimary,
    fontSize: 26,
    fontWeight: "800",
    letterSpacing: -0.5,
  },
  subtitle: {
    color: darkGoldTheme.textSecondary,
    fontSize: 14,
    lineHeight: 20,
    marginTop: 4,
    marginBottom: spacing.lg,
  },
  card: {
    backgroundColor: darkGoldTheme.card,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: darkGoldTheme.cardBorder,
    padding: 16,
    marginBottom: 14,
  },
  cardLabel: {
    color: darkGoldTheme.textSecondary,
    fontSize: 12,
    fontWeight: "700",
    marginBottom: 10,
  },
  miniLabel: {
    color: darkGoldTheme.textMuted,
    fontSize: 11,
    fontWeight: "600",
    marginBottom: 6,
  },
  miniLabelb: {
    color: darkGoldTheme.textSecondary,
    fontSize: 11,
    fontWeight: "600",
    marginBottom: 6,
  },
  amountRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: darkGoldTheme.inputBg,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: darkGoldTheme.inputBorder,
    paddingHorizontal: 14,
    height: 58,
    marginBottom: 12,
  },
  currencyPrefix: {
    color: darkGoldTheme.goldBright,
    fontSize: 24,
    fontWeight: "800",
    marginRight: 6,
  },
  heroInput: {
    flex: 1,
    color: darkGoldTheme.textPrimary,
    fontSize: 28,
    fontWeight: "800",
    paddingVertical: 0,
  },
  input: {
    height: 46,
    borderRadius: 14,
    backgroundColor: darkGoldTheme.inputBg,
    borderWidth: 1,
    borderColor: darkGoldTheme.inputBorder,
    paddingHorizontal: 13,
    color: darkGoldTheme.textPrimary,
    fontSize: 15,
    fontWeight: "600",
    marginBottom: 10,
  },
  chipWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  sectionGap: {
    marginBottom: 14,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radii.pill,
    backgroundColor: "rgba(255, 248, 228, 0.05)",
    borderWidth: 1,
    borderColor: darkGoldTheme.inputBorder,
  },
  chipActive: {
    backgroundColor: darkGoldTheme.goldBright,
    borderColor: "#FBE6A2",
  },
  chipText: {
    color: darkGoldTheme.textSecondary,
    fontSize: 13,
    fontWeight: "600",
  },
  chipTextActive: {
    color: darkGoldTheme.textOnGold,
    fontWeight: "800",
  },
  gridRow: {
    flexDirection: "row",
    gap: 10,
  },
  gridItem: {
    flex: 1,
  },
  previewPill: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "rgba(229, 184, 75, 0.10)",
    borderWidth: 1,
    borderColor: "rgba(229, 184, 75, 0.25)",
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginTop: 4,
  },
  previewLabel: {
    color: darkGoldTheme.textSecondary,
    fontSize: 13,
    fontWeight: "600",
  },
  previewValue: {
    color: darkGoldTheme.goldBright,
    fontSize: 15,
    fontWeight: "800",
  },
  helperText: {
    color: darkGoldTheme.textMuted,
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 12,
  },
  uploadBox: {
    borderRadius: 16,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: darkGoldTheme.cardBorderStrong,
    backgroundColor: "rgba(229, 184, 75, 0.08)",
    paddingVertical: 16,
    paddingHorizontal: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  uploadText: {
    color: darkGoldTheme.goldBright,
    fontSize: 14,
    fontWeight: "700",
  },
  summaryStrip: {
    flexDirection: "row",
    backgroundColor: darkGoldTheme.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: darkGoldTheme.cardBorder,
    padding: 14,
    marginBottom: 14,
    gap: 8,
  },
  summaryCol: {
    flex: 1,
  },
  summaryLabel: {
    color: darkGoldTheme.textMuted,
    fontSize: 11,
    fontWeight: "600",
  },
  summaryValue: {
    color: darkGoldTheme.textPrimary,
    fontSize: 14,
    fontWeight: "800",
    marginTop: 3,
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
});
