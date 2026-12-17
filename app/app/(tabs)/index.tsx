import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useFocusEffect } from "expo-router";
import Svg, { Defs, LinearGradient, Path, RadialGradient, Rect, Stop } from "react-native-svg";
import { apiRequest, getHealth } from "../../src/api/client";
import { ArrowBadgeIcon, CategoryIcon } from "../../src/components/GoldIcons";
import { useSession } from "../../src/store/session";
import { darkGoldTheme, radii, spacing } from "../../src/theme/theme";

const nemoLogo = require("../../assets/nemo-logo.png");

type DashboardTransaction = {
  _id: string;
  type: "income" | "expense";
  amount: number;
  category: string;
  description?: string;
  date: string;
};

type DashboardCategory = {
  category: string;
  spent: number;
  limit: number;
  remaining: number;
};

type DashboardData = {
  month: string;
  safeToSpend: { value: number; source: string };
  estimated: boolean;
  income: { value: number; source: string };
  expenses: { value: number; source: string };
  balanceSoFar: { value: number; source: string };
  categories?: DashboardCategory[];
  latestTransactions: DashboardTransaction[];
};

function formatINR(value: number) {
  const abs = Math.abs(Math.round(value)).toLocaleString("en-IN");
  return value < 0 ? `-₹${abs}` : `₹${abs}`;
}

function formatTransactionDate(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Recent";
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfDate = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const diffDays = Math.round((startOfToday - startOfDate) / 86_400_000);
  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  return date.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

function capitalize(text: string) {
  if (!text) return "";
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export default function HomeScreen() {
  const [health, setHealth] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState("all");
  const token = useSession((state) => state.accessToken);
  const userName = useSession((state) => state.user?.name);

  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  const lastLoadAtRef = useRef(0);

  const load = useCallback(async () => {
    lastLoadAtRef.current = Date.now();
    setError(null);
    getHealth()
      .then((result) => setHealth(`${result.service}: ${result.status}`))
      .catch((reason: unknown) =>
        setError(reason instanceof Error ? reason.message : "Could not reach Nemo API"),
      );

    if (token) {
      try {
        const month = new Date().toISOString().slice(0, 7);
        const data = await apiRequest<DashboardData>(`/dashboard?month=${month}`, { token });
        setDashboard(data);
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : "Could not load dashboard");
      }
    }
  }, [token]);

  const loadIfStale = useCallback(() => {
    if (Date.now() - lastLoadAtRef.current < 250) return;
    void load();
  }, [load]);

  useEffect(() => {
    loadIfStale();
  }, [loadIfStale]);

  useFocusEffect(
    useCallback(() => {
      loadIfStale();
    }, [loadIfStale]),
  );

  async function refresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  const filterChips = useMemo(() => {
    const set = new Set<string>(["all"]);
    dashboard?.latestTransactions.forEach((item) => {
      if (item.category) set.add(item.category.toLowerCase());
    });
    dashboard?.categories?.forEach((item) => {
      if (item.category) set.add(item.category.toLowerCase());
    });
    return [...set];
  }, [dashboard]);

  const filteredTransactions = useMemo(() => {
    const items = dashboard?.latestTransactions ?? [];
    if (selectedCategory === "all") return items;
    return items.filter((item) => item.category.toLowerCase() === selectedCategory);
  }, [dashboard, selectedCategory]);

  return (
    <View style={styles.root}>
      {/* Ambient golden glow behind header & hero card */}
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Svg width="100%" height="100%" viewBox="0 0 400 860" preserveAspectRatio="xMidYMid slice">
          <Defs>
            <RadialGradient id="homeTopGlow" cx="50%" cy="22%" r="54%">
              <Stop offset="0%" stopColor="#D99B26" stopOpacity="0.34" />
              <Stop offset="45%" stopColor="#8F5E0F" stopOpacity="0.14" />
              <Stop offset="100%" stopColor="#090806" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Rect x="0" y="0" width="400" height="860" fill="#090806" />
          <Rect x="0" y="0" width="400" height="520" fill="url(#homeTopGlow)" />
        </Svg>
      </View>

      <SafeAreaView style={styles.safeArea} edges={["top"]}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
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
            <View style={styles.headerTextWrap}>
              <Text style={styles.greeting}>{greeting} 👋</Text>
              <Text style={styles.userName} numberOfLines={1}>
                {userName?.trim() || "Welcome"}
              </Text>
            </View>
            <Pressable
              onPress={() => router.push("/(tabs)/settings")}
              accessibilityRole="button"
              accessibilityLabel="Open settings"
              style={({ pressed }) => [styles.avatarButton, pressed && { opacity: 0.82 }]}
            >
              <Image source={nemoLogo} style={styles.avatarLogo} resizeMode="contain" />
            </Pressable>
          </View>

          {!dashboard && !error ? (
            <View style={styles.statusCard}>
              <ActivityIndicator color={darkGoldTheme.goldBright} />
              <Text style={styles.statusText}>{health ?? "Loading your financial snapshot..."}</Text>
            </View>
          ) : null}

          {error ? (
            <View style={styles.errorCard}>
              <Text style={styles.errorText}>{error}</Text>
              <Pressable onPress={() => void load()} style={styles.retryPill}>
                <Text style={styles.retryText}>Retry</Text>
              </Pressable>
            </View>
          ) : null}

          {dashboard ? (
            <>
              {/* Luminous Gold Hero Balance Card */}
              <View style={styles.heroCard}>
                <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                  <Svg width="100%" height="100%" preserveAspectRatio="none">
                    <Defs>
                      <LinearGradient id="heroCardGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                        <Stop offset="0%" stopColor="#FBE6A2" />
                        <Stop offset="52%" stopColor="#E5B647" />
                        <Stop offset="100%" stopColor="#C1841A" />
                      </LinearGradient>
                      <RadialGradient id="heroCardSheen" cx="72%" cy="28%" r="60%">
                        <Stop offset="0%" stopColor="#FFF6D4" stopOpacity="0.62" />
                        <Stop offset="100%" stopColor="#E5B647" stopOpacity="0" />
                      </RadialGradient>
                    </Defs>
                    <Rect x="0" y="0" width="100%" height="100%" fill="url(#heroCardGrad)" />
                    <Rect x="0" y="0" width="100%" height="100%" fill="url(#heroCardSheen)" />
                  </Svg>
                </View>

                <View style={styles.heroTopRow}>
                  <Text style={styles.heroLabel}>Safe to spend</Text>
                  <View style={styles.heroBadge}>
                    <Text style={styles.heroBadgeText}>
                      {dashboard.estimated ? "Estimated" : "Calculated"}
                    </Text>
                  </View>
                </View>

                <Text
                  style={[
                    styles.heroAmount,
                    dashboard.safeToSpend.value < 0 && styles.heroAmountNegative,
                  ]}
                >
                  {formatINR(dashboard.safeToSpend.value)}
                </Text>

                <Text style={styles.heroBalanceLine}>
                  Balance so far: {formatINR(dashboard.balanceSoFar.value)}
                </Text>

                <View style={styles.heroSubTiles}>
                  <View style={styles.subTile}>
                    <View style={styles.subTileHeader}>
                      <View style={[styles.subTileIcon, styles.incomeIconBg]}>
                        <ArrowBadgeIcon direction="down" color={darkGoldTheme.goldBright} size={13} />
                      </View>
                      <Text style={styles.subTileLabel}>Income</Text>
                    </View>
                    <Text style={styles.subTileValue}>{formatINR(dashboard.income.value)}</Text>
                  </View>

                  <View style={styles.subTile}>
                    <View style={styles.subTileHeader}>
                      <View style={[styles.subTileIcon, styles.expenseIconBg]}>
                        <ArrowBadgeIcon direction="up" color={darkGoldTheme.danger} size={13} />
                      </View>
                      <Text style={styles.subTileLabel}>Expenses</Text>
                    </View>
                    <Text style={styles.subTileValue}>{formatINR(dashboard.expenses.value)}</Text>
                  </View>
                </View>
              </View>

              {/* Transactions Header + Chips */}
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>Transactions</Text>
                <Pressable
                  onPress={() => router.navigate("/(tabs)/money")}
                  hitSlop={8}
                  accessibilityRole="button"
                >
                  <Text style={styles.seeAllText}>See all →</Text>
                </Pressable>
              </View>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chipRow}
              >
                {filterChips.map((chip) => {
                  const active = selectedCategory === chip;
                  return (
                    <Pressable
                      key={chip}
                      onPress={() => setSelectedCategory(chip)}
                      style={[styles.chip, active && styles.chipActive]}
                    >
                      {chip !== "all" ? (
                        <CategoryIcon
                          category={chip}
                          color={active ? darkGoldTheme.textOnGold : darkGoldTheme.textSecondary}
                          size={14}
                        />
                      ) : null}
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>
                        {capitalize(chip)}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>

              {/* Curved golden horizon divider */}
              <View pointerEvents="none" style={styles.horizonWrap}>
                <Svg width="100%" height="18" viewBox="0 0 360 18" preserveAspectRatio="none">
                  <Defs>
                    <LinearGradient id="horizonLine" x1="0%" y1="0%" x2="100%" y2="0%">
                      <Stop offset="0%" stopColor="#D9A434" stopOpacity="0" />
                      <Stop offset="50%" stopColor="#ECC25A" stopOpacity="0.45" />
                      <Stop offset="100%" stopColor="#D9A434" stopOpacity="0" />
                    </LinearGradient>
                  </Defs>
                  <Path
                    d="M0 10 Q168 4 175 11 L180 15 L185 11 Q192 4 360 10"
                    stroke="url(#horizonLine)"
                    strokeWidth="1.2"
                    fill="none"
                  />
                </Svg>
              </View>

              {/* Transactions List */}
              <View style={styles.listSection}>
                {filteredTransactions.length ? (
                  filteredTransactions.map((item) => {
                    const isExpense = item.type === "expense";
                    return (
                      <Pressable
                        key={item._id}
                        onPress={() => router.navigate("/(tabs)/money")}
                        style={({ pressed }) => [styles.txCard, pressed && { opacity: 0.85 }]}
                      >
                        <View style={styles.txIconBox}>
                          <CategoryIcon
                            category={isExpense ? item.category : "income"}
                            color={isExpense ? darkGoldTheme.goldBright : "#F3CD6D"}
                            size={19}
                          />
                        </View>
                        <View style={styles.txMeta}>
                          <Text style={styles.txTitle} numberOfLines={1}>
                            {item.description?.trim() || capitalize(item.category)}
                          </Text>
                          <Text style={styles.txSub}>
                            {capitalize(item.category)} • {formatTransactionDate(item.date)}
                          </Text>
                        </View>
                        <Text
                          style={[
                            styles.txAmount,
                            isExpense ? styles.txExpense : styles.txIncome,
                          ]}
                        >
                          {isExpense ? "-" : "+"}
                          {formatINR(item.amount)}
                        </Text>
                      </Pressable>
                    );
                  })
                ) : (
                  <View style={styles.emptyCard}>
                    <Text style={styles.emptyTitle}>No transactions here yet</Text>
                    <Text style={styles.emptySub}>
                      Tap + below to add an expense or income entry.
                    </Text>
                  </View>
                )}
              </View>

              {/* Category Spending */}
              {dashboard.categories?.length ? (
                <>
                  <View style={styles.sectionHeader}>
                    <Text style={styles.sectionTitle}>Category spending</Text>
                    <Pressable
                      onPress={() => router.navigate("/(tabs)/plan")}
                      hitSlop={8}
                      accessibilityRole="button"
                    >
                      <Text style={styles.seeAllText}>Budgets →</Text>
                    </Pressable>
                  </View>

                  <View style={styles.listSection}>
                    {dashboard.categories.map((item) => {
                      const ratio = item.limit > 0 ? Math.min(item.spent / item.limit, 1) : 0;
                      const overLimit = item.limit > 0 && item.spent > item.limit;
                      return (
                        <View key={item.category} style={styles.categoryCard}>
                          <View style={styles.categoryTop}>
                            <View style={styles.categoryNameRow}>
                              <CategoryIcon
                                category={item.category}
                                color={darkGoldTheme.goldBright}
                                size={16}
                              />
                              <Text style={styles.categoryName}>{capitalize(item.category)}</Text>
                            </View>
                            <Text style={styles.categoryAmount}>
                              {formatINR(item.spent)}
                              {item.limit ? (
                                <Text style={styles.categoryLimit}>
                                  {" "}
                                  / {formatINR(item.limit)}
                                </Text>
                              ) : null}
                            </Text>
                          </View>
                          {item.limit > 0 ? (
                            <View style={styles.track}>
                              <View
                                style={[
                                  styles.fill,
                                  {
                                    width: `${ratio * 100}%`,
                                    backgroundColor: overLimit
                                      ? darkGoldTheme.danger
                                      : darkGoldTheme.goldBright,
                                  },
                                ]}
                              />
                            </View>
                          ) : null}
                        </View>
                      );
                    })}
                  </View>
                </>
              ) : null}
            </>
          ) : null}
        </ScrollView>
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
  scrollContent: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: 118,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: spacing.md + 4,
  },
  headerTextWrap: {
    flex: 1,
    paddingRight: spacing.md,
  },
  greeting: {
    color: darkGoldTheme.textSecondary,
    fontSize: 13,
    fontWeight: "500",
  },
  userName: {
    color: darkGoldTheme.textPrimary,
    fontSize: 24,
    fontWeight: "800",
    letterSpacing: -0.4,
    marginTop: 2,
  },
  avatarButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "rgba(28, 22, 11, 0.92)",
    borderWidth: 1.5,
    borderColor: darkGoldTheme.cardBorderStrong,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: darkGoldTheme.gold,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.28,
    shadowRadius: 10,
    elevation: 6,
  },
  avatarLogo: {
    width: 38,
    height: 38,
  },
  statusCard: {
    minHeight: 130,
    borderRadius: radii.xl,
    backgroundColor: darkGoldTheme.card,
    borderWidth: 1,
    borderColor: darkGoldTheme.cardBorder,
    padding: spacing.lg,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  statusText: {
    color: darkGoldTheme.textSecondary,
    fontSize: 14,
    fontWeight: "500",
  },
  errorCard: {
    borderRadius: radii.lg,
    backgroundColor: darkGoldTheme.dangerBg,
    borderWidth: 1,
    borderColor: darkGoldTheme.dangerBorder,
    padding: spacing.md,
    alignItems: "center",
    marginBottom: spacing.md,
    gap: 10,
  },
  errorText: {
    color: darkGoldTheme.danger,
    fontSize: 14,
    fontWeight: "600",
    textAlign: "center",
  },
  retryPill: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: radii.pill,
    backgroundColor: "rgba(255, 122, 102, 0.18)",
  },
  retryText: {
    color: darkGoldTheme.textPrimary,
    fontSize: 12,
    fontWeight: "700",
  },
  heroCard: {
    borderRadius: radii.xl,
    padding: 18,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(255, 244, 200, 0.45)",
    shadowColor: darkGoldTheme.gold,
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.28,
    shadowRadius: 24,
    elevation: 12,
    marginBottom: spacing.lg,
  },
  heroTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  heroLabel: {
    color: "#2B1E06",
    fontSize: 13,
    fontWeight: "700",
    opacity: 0.82,
  },
  heroBadge: {
    backgroundColor: "rgba(20, 15, 5, 0.88)",
    borderRadius: radii.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: "rgba(243, 205, 109, 0.28)",
  },
  heroBadgeText: {
    color: "#F3CD6D",
    fontSize: 11,
    fontWeight: "700",
  },
  heroAmount: {
    color: "#140F05",
    fontSize: 36,
    fontWeight: "800",
    letterSpacing: -0.9,
    marginTop: 6,
  },
  heroAmountNegative: {
    color: "#6D1610",
  },
  heroBalanceLine: {
    color: "#382809",
    fontSize: 12,
    fontWeight: "600",
    opacity: 0.78,
    marginTop: 2,
    marginBottom: 14,
  },
  heroSubTiles: {
    flexDirection: "row",
    gap: 10,
  },
  subTile: {
    flex: 1,
    backgroundColor: "rgba(15, 12, 6, 0.90)",
    borderRadius: 18,
    padding: 12,
    borderWidth: 1,
    borderColor: "rgba(255, 226, 150, 0.14)",
  },
  subTileHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 6,
  },
  subTileIcon: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  incomeIconBg: {
    backgroundColor: "rgba(229, 184, 75, 0.16)",
  },
  expenseIconBg: {
    backgroundColor: "rgba(255, 122, 102, 0.16)",
  },
  subTileLabel: {
    color: darkGoldTheme.textSecondary,
    fontSize: 12,
    fontWeight: "600",
  },
  subTileValue: {
    color: darkGoldTheme.textPrimary,
    fontSize: 16,
    fontWeight: "800",
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
    marginTop: 4,
  },
  sectionTitle: {
    color: darkGoldTheme.textPrimary,
    fontSize: 19,
    fontWeight: "800",
    letterSpacing: -0.3,
  },
  seeAllText: {
    color: darkGoldTheme.goldBright,
    fontSize: 13,
    fontWeight: "700",
  },
  chipRow: {
    gap: 8,
    paddingBottom: 6,
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radii.pill,
    backgroundColor: "rgba(22, 18, 11, 0.92)",
    borderWidth: 1,
    borderColor: darkGoldTheme.cardBorder,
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
  horizonWrap: {
    marginTop: 4,
    marginBottom: 8,
  },
  listSection: {
    gap: 10,
    marginBottom: spacing.lg,
  },
  txCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(20, 16, 10, 0.92)",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "rgba(218, 168, 66, 0.14)",
    padding: 13,
    gap: 12,
  },
  txIconBox: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: "rgba(255, 248, 228, 0.05)",
    borderWidth: 1,
    borderColor: "rgba(218, 168, 66, 0.14)",
    alignItems: "center",
    justifyContent: "center",
  },
  txMeta: {
    flex: 1,
  },
  txTitle: {
    color: darkGoldTheme.textPrimary,
    fontSize: 15,
    fontWeight: "700",
  },
  txSub: {
    color: darkGoldTheme.textMuted,
    fontSize: 12,
    fontWeight: "500",
    marginTop: 2,
  },
  txAmount: {
    fontSize: 15,
    fontWeight: "800",
  },
  txExpense: {
    color: darkGoldTheme.danger,
  },
  txIncome: {
    color: darkGoldTheme.goldBright,
  },
  emptyCard: {
    backgroundColor: "rgba(20, 16, 10, 0.82)",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "rgba(218, 168, 66, 0.14)",
    padding: spacing.lg,
    alignItems: "center",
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
  categoryCard: {
    backgroundColor: "rgba(20, 16, 10, 0.92)",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "rgba(218, 168, 66, 0.14)",
    padding: 14,
  },
  categoryTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  categoryNameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  categoryName: {
    color: darkGoldTheme.textPrimary,
    fontSize: 14,
    fontWeight: "700",
  },
  categoryAmount: {
    color: darkGoldTheme.textPrimary,
    fontSize: 13,
    fontWeight: "700",
  },
  categoryLimit: {
    color: darkGoldTheme.textMuted,
    fontWeight: "500",
  },
  track: {
    height: 7,
    borderRadius: 999,
    backgroundColor: "rgba(255, 248, 228, 0.08)",
    overflow: "hidden",
    marginTop: 10,
  },
  fill: {
    height: 7,
    borderRadius: 999,
  },
});
