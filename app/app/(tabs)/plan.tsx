import { useCallback, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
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
import { useFocusEffect } from "expo-router";
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from "react-native-svg";
import { apiRequest } from "../../src/api/client";
import { AuthError, GoldButton } from "../../src/components/AuthUI";
import { CategoryIcon, TabIcon } from "../../src/components/GoldIcons";
import { useSession } from "../../src/store/session";
import { darkGoldTheme, radii, spacing } from "../../src/theme/theme";

type Goal = {
  _id: string;
  title: string;
  targetAmount: number;
  savedAmount: number;
  monthlyContribution: number;
  targetDate: string;
  status: string;
};

type BudgetCategory = { category: string; limit: number };

type DashboardCategoryRow = {
  category: string;
  spent: number;
  limit: number;
  remaining: number;
};

type PlanDashboard = {
  expenses?: { value: number };
  categories?: DashboardCategoryRow[];
};

const QUICK_CATEGORIES = [
  "housing",
  "food",
  "transport",
  "utilities",
  "health",
  "shopping",
  "entertainment",
  "education",
  "other",
];

function capitalize(text: string) {
  if (!text) return "";
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function formatINR(value: number) {
  const abs = Math.abs(Math.round(value)).toLocaleString("en-IN");
  return value < 0 ? `-₹${abs}` : `₹${abs}`;
}

function parseNumericInput(raw: string): number | null {
  const cleaned = raw.replace(/,/g, "").trim();
  if (!cleaned) return null;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}

export default function PlanScreen() {
  const token = useSession((state) => state.accessToken);
  const [activeTab, setActiveTab] = useState<"budgets" | "goals">("budgets");
  const [dashboard, setDashboard] = useState<PlanDashboard | null>(null);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [totalLimit, setTotalLimit] = useState("");
  const [budgetCategory, setBudgetCategory] = useState("");
  const [budgetLimit, setBudgetLimit] = useState("");
  const [categories, setCategories] = useState<BudgetCategory[]>([]);
  const [goalTitle, setGoalTitle] = useState("");
  const [goalAmount, setGoalAmount] = useState("");
  const [goalContribution, setGoalContribution] = useState("");
  const [contributingGoalId, setContributingGoalId] = useState<string | null>(null);
  const [contributionAmount, setContributionAmount] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [budgetDirty, setBudgetDirty] = useState(false);
  const budgetDirtyRef = useRef(false);

  function markBudgetDirty(dirty: boolean) {
    budgetDirtyRef.current = dirty;
    setBudgetDirty(dirty);
  }

  const load = useCallback(async ({ includeBudget = true }: { includeBudget?: boolean } = {}) => {
    if (!token) return;
    setError("");
    try {
      const month = new Date().toISOString().slice(0, 7);
      const [dashRes, goalsRes, budgetRes] = await Promise.all([
        apiRequest<PlanDashboard>(`/dashboard?month=${month}`, { token }),
        apiRequest<{ goals: Goal[] }>("/goals", { token }),
        includeBudget
          ? apiRequest<{ budget?: { totalLimit: number; categories: BudgetCategory[] } }>(
              `/budgets/${month}`,
              { token },
            )
          : Promise.resolve(null),
      ]);
      setDashboard(dashRes);
      setGoals(goalsRes.goals);
      if (budgetRes) {
        setTotalLimit(
          budgetRes.budget?.totalLimit !== undefined && budgetRes.budget.totalLimit > 0
            ? String(budgetRes.budget.totalLimit)
            : "",
        );
        setCategories(budgetRes.budget?.categories ?? []);
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load plan");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useFocusEffect(
    useCallback(() => {
      void load({ includeBudget: !budgetDirtyRef.current });
    }, [load]),
  );

  async function refresh() {
    setRefreshing(true);
    markBudgetDirty(false);
    await load({ includeBudget: true });
    setRefreshing(false);
  }

  function addCategory() {
    const cleanCat = budgetCategory.trim().toLowerCase();
    const limit = parseNumericInput(budgetLimit);
    if (!cleanCat || limit === null || limit < 0) {
      setError("Enter a category name and valid limit.");
      return;
    }
    setError("");
    setNotice("");
    setCategories((items) => [
      ...items.filter((item) => item.category.toLowerCase() !== cleanCat),
      { category: cleanCat, limit },
    ]);
    markBudgetDirty(true);
    setBudgetCategory("");
    setBudgetLimit("");
  }

  async function saveBudget() {
    if (!token) return;
    const total = parseNumericInput(totalLimit);
    if (total === null || total < 0) {
      setError("Enter your total monthly budget.");
      return;
    }
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const month = new Date().toISOString().slice(0, 7);
      await apiRequest(`/budgets/${month}`, {
        method: "PUT",
        token,
        body: { totalLimit: total, categories },
      });
      markBudgetDirty(false);
      setNotice("Monthly budget saved.");
      await load({ includeBudget: true });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save budget");
    } finally {
      setSaving(false);
    }
  }

  async function addGoal() {
    const target = parseNumericInput(goalAmount);
    const monthlyPlan =
      goalContribution.trim() === "" ? 0 : parseNumericInput(goalContribution);
    if (!token || !goalTitle.trim() || target === null || target <= 0) {
      setError("Enter a goal name and target amount greater than zero.");
      return;
    }
    if (monthlyPlan === null || monthlyPlan < 0) {
      setError("Enter a valid monthly contribution.");
      return;
    }
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const targetDate = new Date();
      targetDate.setMonth(targetDate.getMonth() + 6);
      await apiRequest("/goals", {
        method: "POST",
        token,
        body: {
          title: goalTitle.trim(),
          targetAmount: target,
          savedAmount: 0,
          targetDate: targetDate.toISOString(),
          monthlyContribution: monthlyPlan,
        },
      });
      setGoalTitle("");
      setGoalAmount("");
      setGoalContribution("");
      setNotice("Savings goal created.");
      await load({ includeBudget: false });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save goal");
    } finally {
      setSaving(false);
    }
  }

  async function submitContribution(goal: Goal) {
    if (!token) return;
    const amount = parseNumericInput(contributionAmount);
    if (amount === null || amount <= 0) {
      setError("Enter a contribution amount greater than zero.");
      return;
    }
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const result = await apiRequest<{ celebrated?: boolean }>(`/goals/${goal._id}/contribute`, {
        method: "POST",
        token,
        body: { amount },
      });
      setContributingGoalId(null);
      setContributionAmount("");
      setNotice(
        result.celebrated
          ? `Goal "${goal.title}" completed!`
          : `Added ${formatINR(amount)} to "${goal.title}".`,
      );
      await load({ includeBudget: false });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not add contribution");
    } finally {
      setSaving(false);
    }
  }

  function deleteGoal(goal: Goal) {
    if (!token) return;
    Alert.alert("Delete goal", `Delete "${goal.title}"?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          try {
            await apiRequest(`/goals/${goal._id}`, { method: "DELETE", token });
            if (contributingGoalId === goal._id) {
              setContributingGoalId(null);
              setContributionAmount("");
            }
            await load({ includeBudget: false });
          } catch (reason) {
            setError(reason instanceof Error ? reason.message : "Could not delete goal");
          }
        },
      },
    ]);
  }

  const monthLabel = new Date().toLocaleDateString("en-IN", { month: "short", year: "numeric" });
  const spentTotal = dashboard?.expenses?.value ?? 0;
  const parsedTotalBudget = Number(totalLimit) || 0;
  const budgetUsedRatio = parsedTotalBudget > 0 ? Math.min(spentTotal / parsedTotalBudget, 1) : 0;

  const { totalSaved, totalTarget } = useMemo(
    () =>
      goals.reduce(
        (acc, g) => ({
          totalSaved: acc.totalSaved + g.savedAmount,
          totalTarget: acc.totalTarget + g.targetAmount,
        }),
        { totalSaved: 0, totalTarget: 0 },
      ),
    [goals],
  );

  return (
    <View style={styles.root}>
      {/* Ambient dark-gold radial backdrop */}
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Svg width="100%" height="100%" viewBox="0 0 400 860" preserveAspectRatio="xMidYMid slice">
          <Defs>
            <RadialGradient id="planTopGlow" cx="50%" cy="18%" r="54%">
              <Stop offset="0%" stopColor="#D99B26" stopOpacity="0.34" />
              <Stop offset="45%" stopColor="#8F5E0F" stopOpacity="0.14" />
              <Stop offset="100%" stopColor="#090806" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Rect x="0" y="0" width="400" height="860" fill="#090806" />
          <Rect x="0" y="0" width="400" height="520" fill="url(#planTopGlow)" />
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
              <Text style={styles.screenTitle}>Plan</Text>
              <View style={styles.monthPill}>
                <Text style={styles.monthPillText}>{monthLabel}</Text>
              </View>
            </View>

            {/* Luminous Gold Plan Summary Card */}
            <View style={styles.summaryCard}>
              <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                <Svg width="100%" height="100%" preserveAspectRatio="none">
                  <Defs>
                    <LinearGradient id="planHeroGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                      <Stop offset="0%" stopColor="#FBE6A2" />
                      <Stop offset="55%" stopColor="#E5B647" />
                      <Stop offset="100%" stopColor="#C1841A" />
                    </LinearGradient>
                  </Defs>
                  <Rect x="0" y="0" width="100%" height="100%" fill="url(#planHeroGrad)" />
                </Svg>
              </View>

              <View style={styles.summaryGrid}>
                <View style={styles.summaryTile}>
                  <Text style={styles.summaryTileLabel}>Monthly Budget</Text>
                  <Text style={styles.summaryTileValue}>
                    {parsedTotalBudget > 0 ? formatINR(parsedTotalBudget) : "Not set"}
                  </Text>
                  <Text style={styles.summaryTileSub}>
                    Spent {formatINR(spentTotal)}
                  </Text>
                </View>

                <View style={styles.summaryTile}>
                  <Text style={styles.summaryTileLabel}>Savings Goals</Text>
                  <Text style={styles.summaryTileValue}>{formatINR(totalSaved)}</Text>
                  <Text style={styles.summaryTileSub}>
                    {totalTarget > 0 ? `of ${formatINR(totalTarget)}` : `${goals.length} active`}
                  </Text>
                </View>
              </View>

              {parsedTotalBudget > 0 ? (
                <View style={styles.heroTrack}>
                  <View
                    style={[
                      styles.heroFill,
                      {
                        width: `${budgetUsedRatio * 100}%`,
                        backgroundColor:
                          spentTotal > parsedTotalBudget ? "#8E1B14" : "#140F05",
                      },
                    ]}
                  />
                </View>
              ) : null}
            </View>

            {/* Segmented Tab Switch: Budgets | Goals */}
            <View style={styles.segmentWrap}>
              <Pressable
                onPress={() => setActiveTab("budgets")}
                style={[styles.segmentPill, activeTab === "budgets" && styles.segmentPillActive]}
              >
                <Text
                  style={[
                    styles.segmentLabel,
                    activeTab === "budgets" && styles.segmentLabelActive,
                  ]}
                >
                  Budgets
                </Text>
              </Pressable>

              <Pressable
                onPress={() => setActiveTab("goals")}
                style={[styles.segmentPill, activeTab === "goals" && styles.segmentPillActive]}
              >
                <Text
                  style={[
                    styles.segmentLabel,
                    activeTab === "goals" && styles.segmentLabelActive,
                  ]}
                >
                  Goals ({goals.length})
                </Text>
              </Pressable>
            </View>

            <AuthError message={error} />

            {notice ? (
              <View style={styles.noticeBox}>
                <Text style={styles.noticeText}>{notice}</Text>
              </View>
            ) : null}

            {loading && !refreshing ? (
              <View style={styles.loadingWrap}>
                <ActivityIndicator color={darkGoldTheme.goldBright} />
              </View>
            ) : null}

            {activeTab === "budgets" ? (
              <>
                <Text style={styles.sectionTitle}>Category progress</Text>
                {dashboard?.categories?.length ? (
                  <View style={styles.listGap}>
                    {dashboard.categories.map((item) => {
                      const ratio = item.limit > 0 ? item.spent / item.limit : 0;
                      const barColor =
                        ratio > 1
                          ? darkGoldTheme.danger
                          : ratio >= 0.8
                            ? "#F5A524"
                            : darkGoldTheme.goldBright;
                      return (
                        <View key={item.category} style={styles.glassCard}>
                          <View style={styles.rowBetween}>
                            <View style={styles.catLabelRow}>
                              <View style={styles.catIconBox}>
                                <CategoryIcon
                                  category={item.category}
                                  color={darkGoldTheme.goldBright}
                                  size={16}
                                />
                              </View>
                              <Text style={styles.cardHeading}>{capitalize(item.category)}</Text>
                            </View>
                            <Text style={styles.amountMeta}>
                              {formatINR(item.spent)}
                              {item.limit > 0 ? (
                                <Text style={styles.amountLimit}>
                                  {" "}
                                  / {formatINR(item.limit)}
                                </Text>
                              ) : null}
                            </Text>
                          </View>

                          {item.limit > 0 ? (
                            <>
                              <View style={styles.track}>
                                <View
                                  style={[
                                    styles.fill,
                                    {
                                      width: `${Math.min(ratio * 100, 100)}%`,
                                      backgroundColor: barColor,
                                    },
                                  ]}
                                />
                              </View>
                              <Text
                                style={[
                                  styles.remainingText,
                                  item.remaining < 0 && { color: darkGoldTheme.danger },
                                ]}
                              >
                                {item.remaining < 0
                                  ? `${formatINR(Math.abs(item.remaining))} over budget`
                                  : `${formatINR(item.remaining)} remaining`}
                              </Text>
                            </>
                          ) : null}
                        </View>
                      );
                    })}
                  </View>
                ) : (
                  <View style={styles.emptyCard}>
                    <Text style={styles.emptyTitle}>No category limits yet</Text>
                    <Text style={styles.emptySub}>
                      Add category limits below to track spending progress.
                    </Text>
                  </View>
                )}

                <View style={styles.sectionHeaderRow}>
                  <Text style={styles.sectionTitle}>Monthly budget setup</Text>
                  {budgetDirty ? (
                    <View style={styles.unsavedPill}>
                      <Text style={styles.unsavedText}>Unsaved changes</Text>
                    </View>
                  ) : null}
                </View>
                <View style={styles.glassCard}>
                  <Text style={styles.fieldLabel}>Total monthly limit (₹)</Text>
                  <TextInput
                    accessibilityLabel="Total monthly limit"
                    style={styles.input}
                    value={totalLimit}
                    onChangeText={(text) => {
                      setTotalLimit(text);
                      markBudgetDirty(true);
                    }}
                    keyboardType="numeric"
                    placeholder="e.g. 35000"
                    placeholderTextColor={darkGoldTheme.textMuted}
                    selectionColor={darkGoldTheme.goldBright}
                  />

                  <Text style={styles.fieldLabel}>Quick pick category</Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.quickCatRow}
                  >
                    {QUICK_CATEGORIES.map((cat) => {
                      const selected = budgetCategory.trim().toLowerCase() === cat;
                      return (
                        <Pressable
                          key={cat}
                          onPress={() => setBudgetCategory(cat)}
                          style={[styles.quickChip, selected && styles.quickChipActive]}
                        >
                          <Text
                            style={[
                              styles.quickChipText,
                              selected && styles.quickChipTextActive,
                            ]}
                          >
                            {capitalize(cat)}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>

                  <View style={styles.inlineInputs}>
                    <TextInput
                      accessibilityLabel="Category name"
                      style={[styles.input, styles.inlineInputLeft]}
                      value={budgetCategory}
                      onChangeText={setBudgetCategory}
                      placeholder="Category (e.g. food)"
                      placeholderTextColor={darkGoldTheme.textMuted}
                      selectionColor={darkGoldTheme.goldBright}
                    />
                    <TextInput
                      accessibilityLabel="Category limit"
                      style={[styles.input, styles.inlineInputRight]}
                      value={budgetLimit}
                      onChangeText={setBudgetLimit}
                      keyboardType="numeric"
                      placeholder="Limit ₹"
                      placeholderTextColor={darkGoldTheme.textMuted}
                      selectionColor={darkGoldTheme.goldBright}
                    />
                  </View>

                  <Pressable
                    onPress={addCategory}
                    style={({ pressed }) => [styles.outlineButton, pressed && { opacity: 0.8 }]}
                  >
                    <Text style={styles.outlineButtonText}>+ Add Category Limit</Text>
                  </Pressable>

                  {categories.length ? (
                    <View style={styles.configuredList}>
                      {categories.map((item) => (
                        <View key={item.category} style={styles.configuredRow}>
                          <View style={styles.catLabelRow}>
                            <CategoryIcon
                              category={item.category}
                              color={darkGoldTheme.goldBright}
                              size={15}
                            />
                            <Text style={styles.configuredName}>{capitalize(item.category)}</Text>
                          </View>
                          <View style={styles.configuredRight}>
                            <Text style={styles.configuredAmount}>{formatINR(item.limit)}</Text>
                            <Pressable
                              onPress={() => {
                                setCategories((items) =>
                                  items.filter((c) => c.category !== item.category),
                                );
                                markBudgetDirty(true);
                              }}
                              hitSlop={10}
                              accessibilityLabel={`Remove ${item.category}`}
                            >
                              <TabIcon name="trash" color={darkGoldTheme.textMuted} size={15} />
                            </Pressable>
                          </View>
                        </View>
                      ))}
                    </View>
                  ) : null}

                  <GoldButton label="Save Budget" onPress={saveBudget} loading={saving} />
                </View>
              </>
            ) : (
              <>
                <Text style={styles.sectionTitle}>Your savings goals</Text>
                {goals.length ? (
                  <View style={styles.listGap}>
                    {goals.map((goal) => {
                      const ratio =
                        goal.targetAmount > 0 ? Math.min(goal.savedAmount / goal.targetAmount, 1) : 0;
                      const pct = Math.round(ratio * 100);
                      const isCompleted = goal.status === "completed";
                      const isContributing = contributingGoalId === goal._id;

                      return (
                        <View key={goal._id} style={styles.glassCard}>
                          <View style={styles.rowBetween}>
                            <View style={styles.goalTitleWrap}>
                              <Text style={styles.cardHeading}>{goal.title}</Text>
                              {goal.monthlyContribution > 0 ? (
                                <Text style={styles.goalSub}>
                                  Plan: {formatINR(goal.monthlyContribution)} / month
                                </Text>
                              ) : null}
                            </View>

                            <View style={styles.goalTopRight}>
                              <View style={[styles.pctBadge, isCompleted && styles.pctBadgeDone]}>
                                <Text
                                  style={[
                                    styles.pctBadgeText,
                                    isCompleted && styles.pctBadgeTextDone,
                                  ]}
                                >
                                  {isCompleted ? "Completed" : `${pct}%`}
                                </Text>
                              </View>
                              <Pressable
                                onPress={() => deleteGoal(goal)}
                                hitSlop={10}
                                accessibilityLabel={`Delete ${goal.title}`}
                              >
                                <TabIcon name="trash" color={darkGoldTheme.textMuted} size={15} />
                              </Pressable>
                            </View>
                          </View>

                          <Text style={styles.goalAmounts}>
                            {formatINR(goal.savedAmount)}{" "}
                            <Text style={styles.amountLimit}>
                              / {formatINR(goal.targetAmount)}
                            </Text>
                          </Text>

                          <View style={styles.track}>
                            <View
                              style={[
                                styles.fill,
                                {
                                  width: `${pct}%`,
                                  backgroundColor: darkGoldTheme.goldBright,
                                },
                              ]}
                            />
                          </View>

                          {!isCompleted ? (
                            isContributing ? (
                              <View style={styles.contribBox}>
                                <View style={styles.presetRow}>
                                  {[500, 1000, 5000].map((preset) => (
                                    <Pressable
                                      key={preset}
                                      onPress={() => setContributionAmount(String(preset))}
                                      style={styles.presetChip}
                                    >
                                      <Text style={styles.presetText}>+{formatINR(preset)}</Text>
                                    </Pressable>
                                  ))}
                                </View>

                                <View style={styles.contribInputRow}>
                                  <TextInput
                                    accessibilityLabel="Contribution amount"
                                    style={[styles.input, styles.contribInput]}
                                    value={contributionAmount}
                                    onChangeText={setContributionAmount}
                                    keyboardType="numeric"
                                    placeholder="Amount ₹"
                                    placeholderTextColor={darkGoldTheme.textMuted}
                                    selectionColor={darkGoldTheme.goldBright}
                                    autoFocus
                                  />
                                  <Pressable
                                    onPress={() => submitContribution(goal)}
                                    disabled={saving}
                                    style={styles.contribSaveBtn}
                                  >
                                    <Text style={styles.contribSaveText}>Add</Text>
                                  </Pressable>
                                  <Pressable
                                    onPress={() => {
                                      setContributingGoalId(null);
                                      setContributionAmount("");
                                    }}
                                    style={styles.contribCancelBtn}
                                  >
                                    <Text style={styles.contribCancelText}>Cancel</Text>
                                  </Pressable>
                                </View>
                              </View>
                            ) : (
                              <Pressable
                                onPress={() => {
                                  setContributingGoalId(goal._id);
                                  setContributionAmount(
                                    goal.monthlyContribution > 0
                                      ? String(goal.monthlyContribution)
                                      : "",
                                  );
                                }}
                                style={styles.contributeTrigger}
                              >
                                <Text style={styles.contributeTriggerText}>+ Add contribution</Text>
                              </Pressable>
                            )
                          ) : null}
                        </View>
                      );
                    })}
                  </View>
                ) : (
                  <View style={styles.emptyCard}>
                    <Text style={styles.emptyTitle}>No savings goals yet</Text>
                    <Text style={styles.emptySub}>
                      Create your first goal below to start tracking milestones.
                    </Text>
                  </View>
                )}

                <Text style={styles.sectionTitle}>Create a savings goal</Text>
                <View style={styles.glassCard}>
                  <Text style={styles.fieldLabel}>Goal name</Text>
                  <TextInput
                    accessibilityLabel="Goal name"
                    style={styles.input}
                    value={goalTitle}
                    onChangeText={setGoalTitle}
                    placeholder="e.g. Emergency fund, Goa trip"
                    placeholderTextColor={darkGoldTheme.textMuted}
                    selectionColor={darkGoldTheme.goldBright}
                  />

                  <View style={styles.inlineInputs}>
                    <View style={styles.inlineHalf}>
                      <Text style={styles.fieldLabel}>Target amount (₹)</Text>
                      <TextInput
                        accessibilityLabel="Target amount"
                        style={styles.input}
                        value={goalAmount}
                        onChangeText={setGoalAmount}
                        keyboardType="numeric"
                        placeholder="50000"
                        placeholderTextColor={darkGoldTheme.textMuted}
                        selectionColor={darkGoldTheme.goldBright}
                      />
                    </View>
                    <View style={styles.inlineHalf}>
                      <Text style={styles.fieldLabel}>Monthly plan (₹)</Text>
                      <TextInput
                        accessibilityLabel="Monthly contribution"
                        style={styles.input}
                        value={goalContribution}
                        onChangeText={setGoalContribution}
                        keyboardType="numeric"
                        placeholder="5000"
                        placeholderTextColor={darkGoldTheme.textMuted}
                        selectionColor={darkGoldTheme.goldBright}
                      />
                    </View>
                  </View>

                  <GoldButton label="Create Goal" onPress={addGoal} loading={saving} />
                </View>
              </>
            )}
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
    paddingBottom: 120,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: spacing.md,
  },
  screenTitle: {
    color: darkGoldTheme.textPrimary,
    fontSize: 26,
    fontWeight: "800",
    letterSpacing: -0.4,
  },
  monthPill: {
    backgroundColor: "rgba(28, 22, 11, 0.92)",
    borderWidth: 1,
    borderColor: darkGoldTheme.cardBorder,
    borderRadius: radii.pill,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  monthPillText: {
    color: darkGoldTheme.goldBright,
    fontSize: 12,
    fontWeight: "700",
  },
  summaryCard: {
    borderRadius: radii.xl,
    padding: 16,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(255, 244, 200, 0.45)",
    marginBottom: spacing.md,
    shadowColor: darkGoldTheme.gold,
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.25,
    shadowRadius: 20,
    elevation: 10,
  },
  summaryGrid: {
    flexDirection: "row",
    gap: 10,
  },
  summaryTile: {
    flex: 1,
    backgroundColor: "rgba(15, 12, 6, 0.90)",
    borderRadius: 18,
    padding: 13,
    borderWidth: 1,
    borderColor: "rgba(255, 226, 150, 0.14)",
  },
  summaryTileLabel: {
    color: darkGoldTheme.textSecondary,
    fontSize: 12,
    fontWeight: "600",
  },
  summaryTileValue: {
    color: darkGoldTheme.textPrimary,
    fontSize: 19,
    fontWeight: "800",
    marginTop: 4,
  },
  summaryTileSub: {
    color: darkGoldTheme.goldBright,
    fontSize: 11,
    fontWeight: "600",
    marginTop: 3,
  },
  heroTrack: {
    height: 6,
    borderRadius: 999,
    backgroundColor: "rgba(20, 15, 5, 0.22)",
    overflow: "hidden",
    marginTop: 12,
  },
  heroFill: {
    height: 6,
    borderRadius: 999,
  },
  segmentWrap: {
    flexDirection: "row",
    backgroundColor: "rgba(20, 16, 10, 0.94)",
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: darkGoldTheme.cardBorder,
    padding: 4,
    marginBottom: spacing.md,
    gap: 6,
  },
  segmentPill: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: radii.pill,
    alignItems: "center",
  },
  segmentPillActive: {
    backgroundColor: darkGoldTheme.goldBright,
  },
  segmentLabel: {
    color: darkGoldTheme.textSecondary,
    fontSize: 14,
    fontWeight: "700",
  },
  segmentLabelActive: {
    color: darkGoldTheme.textOnGold,
    fontWeight: "800",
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
  loadingWrap: {
    paddingVertical: 16,
    alignItems: "center",
  },
  sectionTitle: {
    color: darkGoldTheme.textPrimary,
    fontSize: 19,
    fontWeight: "800",
    letterSpacing: -0.3,
    marginTop: 6,
    marginBottom: 10,
  },
  sectionHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  unsavedPill: {
    backgroundColor: "rgba(229, 184, 75, 0.14)",
    borderWidth: 1,
    borderColor: "rgba(229, 184, 75, 0.30)",
    borderRadius: radii.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  unsavedText: {
    color: darkGoldTheme.goldBright,
    fontSize: 11,
    fontWeight: "700",
  },
  listGap: {
    gap: 10,
    marginBottom: spacing.md,
  },
  glassCard: {
    backgroundColor: darkGoldTheme.card,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: darkGoldTheme.cardBorder,
    padding: 16,
    marginBottom: 10,
  },
  rowBetween: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
  },
  catLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  catIconBox: {
    width: 30,
    height: 30,
    borderRadius: 10,
    backgroundColor: "rgba(255, 248, 228, 0.06)",
    borderWidth: 1,
    borderColor: "rgba(218, 168, 66, 0.14)",
    alignItems: "center",
    justifyContent: "center",
  },
  cardHeading: {
    color: darkGoldTheme.textPrimary,
    fontSize: 15,
    fontWeight: "700",
  },
  amountMeta: {
    color: darkGoldTheme.textPrimary,
    fontSize: 14,
    fontWeight: "800",
  },
  amountLimit: {
    color: darkGoldTheme.textMuted,
    fontWeight: "500",
  },
  track: {
    height: 8,
    borderRadius: 999,
    backgroundColor: "rgba(255, 248, 228, 0.08)",
    overflow: "hidden",
    marginTop: 10,
  },
  fill: {
    height: 8,
    borderRadius: 999,
  },
  remainingText: {
    color: darkGoldTheme.textMuted,
    fontSize: 12,
    fontWeight: "600",
    marginTop: 6,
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
  quickCatRow: {
    gap: 8,
    paddingBottom: 12,
  },
  quickChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.pill,
    backgroundColor: "rgba(255, 248, 228, 0.05)",
    borderWidth: 1,
    borderColor: darkGoldTheme.inputBorder,
  },
  quickChipActive: {
    backgroundColor: darkGoldTheme.goldBright,
    borderColor: "#FBE6A2",
  },
  quickChipText: {
    color: darkGoldTheme.textSecondary,
    fontSize: 12,
    fontWeight: "600",
  },
  quickChipTextActive: {
    color: darkGoldTheme.textOnGold,
    fontWeight: "800",
  },
  inlineInputs: {
    flexDirection: "row",
    gap: 10,
  },
  inlineInputLeft: {
    flex: 1.3,
  },
  inlineInputRight: {
    flex: 0.9,
  },
  inlineHalf: {
    flex: 1,
  },
  outlineButton: {
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: darkGoldTheme.cardBorderStrong,
    backgroundColor: "rgba(229, 184, 75, 0.10)",
    paddingVertical: 12,
    alignItems: "center",
    marginBottom: 12,
  },
  outlineButtonText: {
    color: darkGoldTheme.goldBright,
    fontSize: 14,
    fontWeight: "700",
  },
  configuredList: {
    borderTopWidth: 1,
    borderTopColor: "rgba(218, 168, 66, 0.12)",
    paddingTop: 10,
    marginBottom: 8,
    gap: 8,
  },
  configuredRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 4,
  },
  configuredName: {
    color: darkGoldTheme.textSecondary,
    fontSize: 14,
    fontWeight: "600",
  },
  configuredRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  configuredAmount: {
    color: darkGoldTheme.textPrimary,
    fontSize: 14,
    fontWeight: "700",
  },
  goalTitleWrap: {
    flex: 1,
  },
  goalSub: {
    color: darkGoldTheme.textMuted,
    fontSize: 12,
    marginTop: 2,
  },
  goalTopRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  pctBadge: {
    backgroundColor: "rgba(229, 184, 75, 0.14)",
    borderRadius: radii.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: "rgba(229, 184, 75, 0.25)",
  },
  pctBadgeDone: {
    backgroundColor: darkGoldTheme.goldBright,
    borderColor: "#FBE6A2",
  },
  pctBadgeText: {
    color: darkGoldTheme.goldBright,
    fontSize: 11,
    fontWeight: "700",
  },
  pctBadgeTextDone: {
    color: darkGoldTheme.textOnGold,
    fontWeight: "800",
  },
  goalAmounts: {
    color: darkGoldTheme.textPrimary,
    fontSize: 15,
    fontWeight: "800",
    marginTop: 8,
  },
  contributeTrigger: {
    borderTopWidth: 1,
    borderTopColor: "rgba(218, 168, 66, 0.12)",
    marginTop: 12,
    paddingTop: 11,
    alignItems: "center",
  },
  contributeTriggerText: {
    color: darkGoldTheme.goldBright,
    fontSize: 13,
    fontWeight: "700",
  },
  contribBox: {
    borderTopWidth: 1,
    borderTopColor: "rgba(218, 168, 66, 0.14)",
    marginTop: 12,
    paddingTop: 12,
    gap: 10,
  },
  presetRow: {
    flexDirection: "row",
    gap: 8,
  },
  presetChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radii.pill,
    backgroundColor: "rgba(229, 184, 75, 0.12)",
    borderWidth: 1,
    borderColor: "rgba(229, 184, 75, 0.24)",
  },
  presetText: {
    color: darkGoldTheme.goldBright,
    fontSize: 12,
    fontWeight: "700",
  },
  contribInputRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  contribInput: {
    flex: 1,
    height: 44,
    marginBottom: 0,
  },
  contribSaveBtn: {
    height: 44,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: darkGoldTheme.goldBright,
    alignItems: "center",
    justifyContent: "center",
  },
  contribSaveText: {
    color: darkGoldTheme.textOnGold,
    fontSize: 13,
    fontWeight: "800",
  },
  contribCancelBtn: {
    height: 44,
    paddingHorizontal: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  contribCancelText: {
    color: darkGoldTheme.textMuted,
    fontSize: 13,
    fontWeight: "600",
  },
  emptyCard: {
    backgroundColor: "rgba(20, 16, 10, 0.82)",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "rgba(218, 168, 66, 0.14)",
    padding: spacing.lg,
    alignItems: "center",
    marginBottom: spacing.md,
  },
  emptyTitle: {
    color: darkGoldTheme.textPrimary,
    fontSize: 15,
    fontWeight: "700",
  },
  emptySub: {
    color: darkGoldTheme.textMuted,
    fontSize: 13,
    marginTop: 4,
    textAlign: "center",
  },
});
