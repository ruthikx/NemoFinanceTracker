import { type ComponentRef, useCallback, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Linking,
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
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from "expo-speech-recognition";
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg";
import { apiRequest } from "../../src/api/client";
import {
  listCards,
  type CreditCardRecord,
  type CreditCardSummary,
} from "../../src/api/cards";
import type { StatementRecord } from "../../src/api/statements";
import { AuthError, GoldButton } from "../../src/components/AuthUI";
import { CreditCardsSection } from "../../src/components/CreditCardsSection";
import { ArrowBadgeIcon, CategoryIcon, TabIcon } from "../../src/components/GoldIcons";
import { StatementSection } from "../../src/components/StatementSection";
import { useSession } from "../../src/store/session";
import { darkGoldTheme, radii, spacing } from "../../src/theme/theme";

type Transaction = {
  _id: string;
  type: "income" | "expense";
  amount: number;
  category: string;
  description: string;
  date: string;
  origin: string;
};

const categories = [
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

const CATEGORY_KEYWORDS: Record<string, RegExp> = {
  housing: /\b(housing|house|home|rent|lease|apartment|flat|maintenance|mortgage|landlord|society)\b/i,
  food: /\b(food|lunch|dinner|breakfast|coffee|tea|chai|snacks?|grocery|groceries|zomato|swiggy|restaurant|cafe|pizza|burger|meals?)\b/i,
  transport: /\b(transport|transportation|travel|uber|ola|rapido|cabs?|taxi|auto|metro|bus|train|flights?|petrol|fuel|diesel|parking|toll|commute)\b/i,
  utilities: /\b(utilities|utility|electricity|electric|power|water|gas|wifi|internet|broadband|recharge|mobile|phone|bills?)\b/i,
  health: /\b(doctor|medicine|medicines|pharmacy|medical|hospital|clinic|gym|health|dentist|lab)\b/i,
  shopping: /\b(amazon|flipkart|myntra|shopping|shop|clothes|shoes|shirt|dress|mall|store)\b/i,
  entertainment: /\b(entertainment|movies?|cinema|netflix|spotify|prime|concert|games?|gaming|party|outing)\b/i,
  education: /\b(education|study|courses?|books?|tuition|college|school|udemy|classes|class|exams?)\b/i,
};

function matchExistingCategory(text: string): string | null {
  for (const cat of categories) {
    if (cat === "other") continue;
    const escaped = cat.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (new RegExp(`\\b${escaped}\\b`, "i").test(text)) {
      return cat;
    }
  }
  return null;
}

function parseVoiceTranscript(transcript: string): {
  amount: string | null;
  type: "income" | "expense";
  category: string;
  description: string;
} {
  const cleaned = transcript.trim();
  const amountMatch = cleaned.match(/(?:₹|rs\.?|inr)?\s*(\d[\d,]*(?:\.\d{1,2})?)/i);
  const parsedAmount = amountMatch ? amountMatch[1].replace(/,/g, "") : null;

  const isIncome = /\b(salary|income|earn|earned|received|credited|freelance|bonus|refund|dividend|stipend|paycheck)\b/i.test(
    cleaned,
  );
  let matchedCategory = matchExistingCategory(cleaned) ?? "other";
  if (matchedCategory === "other") {
    for (const [cat, pattern] of Object.entries(CATEGORY_KEYWORDS)) {
      if (pattern.test(cleaned)) {
        matchedCategory = cat;
        break;
      }
    }
  }

  return {
    amount: parsedAmount,
    type: isIncome ? "income" : "expense",
    category: matchedCategory,
    description: cleaned,
  };
}

export default function MoneyScreen() {
  const token = useSession((state) => state.accessToken);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const amountInputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [statements, setStatements] = useState<StatementRecord[]>([]);
  const [cards, setCards] = useState<CreditCardRecord[]>([]);
  const [cardSummary, setCardSummary] = useState<CreditCardSummary>({
    count: 0,
    totalBalance: 0,
    totalLimit: 0,
    totalAvailable: 0,
    utilizationPercent: null,
  });
  const [plaidConfigured, setPlaidConfigured] = useState(false);
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("other");
  const [type, setType] = useState<"income" | "expense">("expense");
  const [filter, setFilter] = useState("all");
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [voiceText, setVoiceText] = useState("");
  const [listening, setListening] = useState(false);
  const [amountFocused, setAmountFocused] = useState(false);
  const [descFocused, setDescFocused] = useState(false);

  const applyVoiceTranscript = useCallback(
    async (transcript: string) => {
      const text = transcript.trim();
      if (!text) return;

      const parsed = parseVoiceTranscript(text);
      if (parsed.amount) {
        setAmount(parsed.amount);
      } else if (token) {
        try {
          const serverParsed = await apiRequest<{
            fields: { incomeAmount: string | number | null; rentAmount: string | number | null };
          }>("/onboarding/parse-voice", {
            method: "POST",
            token,
            body: { transcript: text },
          });
          const fallbackVal = serverParsed.fields.incomeAmount ?? serverParsed.fields.rentAmount;
          if (fallbackVal) setAmount(String(fallbackVal));
        } catch {
          // Keep user's existing amount if server parse is unavailable
        }
      }

      setType(parsed.type);
      setCategory(parsed.category);
      setDescription(parsed.description);
    },
    [token],
  );

  useSpeechRecognitionEvent("start", () => setListening(true));
  useSpeechRecognitionEvent("end", () => setListening(false));

  useSpeechRecognitionEvent("result", (event) => {
    const transcript = event.results?.[0]?.transcript ?? "";
    setVoiceText(transcript);
    if (event.isFinal && transcript.trim()) {
      void applyVoiceTranscript(transcript);
    }
  });

  useSpeechRecognitionEvent("error", (event) => {
    setListening(false);
    if (event.error === "aborted") return;
    setError(event.message || event.error || "Voice recognition failed");
  });

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError("");
    try {
      const month = new Date().toISOString().slice(0, 7);
      const [txRes, stmtRes, cardsRes] = await Promise.all([
        apiRequest<{ transactions: Transaction[] }>(`/transactions?month=${month}`, { token }),
        apiRequest<{ statements: StatementRecord[] }>("/statements", { token }),
        listCards(token),
      ]);
      setTransactions(txRes.transactions);
      setStatements(stmtRes.statements);
      setCards(cardsRes.cards);
      setCardSummary(cardsRes.summary);
      setPlaidConfigured(cardsRes.plaidConfigured);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load transactions");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  async function refresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  function resetForm() {
    setAmount("");
    setDescription("");
    setVoiceText("");
    setCategory("other");
    setEditing(null);
  }

  async function saveTransaction() {
    const value = Number(amount);
    if (!token || !Number.isFinite(value) || value <= 0) {
      setError("Enter a valid amount greater than zero.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const body = {
        type,
        amount: value,
        category,
        description: description.trim(),
        date: editing?.date ?? new Date().toISOString(),
        origin: editing ? editing.origin : voiceText ? "voice" : "manual",
      };
      if (editing) {
        await apiRequest(`/transactions/${editing._id}`, { method: "PATCH", token, body });
      } else {
        await apiRequest("/transactions", { method: "POST", token, body });
      }
      resetForm();
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save transaction");
    } finally {
      setSaving(false);
    }
  }

  function remove(item: Transaction) {
    if (!token) return;
    Alert.alert("Delete transaction", "Remove this transaction?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          try {
            await apiRequest(`/transactions/${item._id}`, { method: "DELETE", token });
            if (editing?._id === item._id) resetForm();
            await load();
          } catch (reason) {
            setError(reason instanceof Error ? reason.message : "Could not delete transaction");
          }
        },
      },
    ]);
  }

  function edit(item: Transaction) {
    setEditing(item);
    setAmount(String(item.amount));
    setDescription(item.description);
    setCategory(item.category);
    setType(item.type);
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  }

  async function startVoiceEntry() {
    if (listening) {
      ExpoSpeechRecognitionModule.stop();
      return;
    }

    if (!ExpoSpeechRecognitionModule.isRecognitionAvailable()) {
      setError("Speech recognition is not available on this device or build.");
      return;
    }

    const permission = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
    if (!permission.granted) {
      if (!permission.canAskAgain) {
        Alert.alert(
          "Microphone permission needed",
          "Allow microphone and speech recognition access in device settings to use voice entry.",
          [
            { text: "Cancel", style: "cancel" },
            { text: "Open Settings", onPress: () => void Linking.openSettings() },
          ],
        );
      }
      setError("Microphone and speech recognition permission is required.");
      return;
    }

    setError("");
    setVoiceText("");
    ExpoSpeechRecognitionModule.start({
      lang: "en-IN",
      interimResults: true,
      continuous: false,
    });
  }

  async function useVoiceText() {
    if (!voiceText.trim()) return;
    await applyVoiceTranscript(voiceText);
  }

  const filtered = transactions.filter(
    (item) => filter === "all" || item.type === filter || item.category === filter,
  );
  const monthLabel = new Date().toLocaleDateString("en-IN", { month: "short", year: "numeric" });

  return (
    <View style={styles.root}>
      {/* Ambient dark-gold radial backdrop */}
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Svg width="100%" height="100%" viewBox="0 0 400 860" preserveAspectRatio="xMidYMid slice">
          <Defs>
            <RadialGradient id="moneyTopGlow" cx="50%" cy="18%" r="52%">
              <Stop offset="0%" stopColor="#D99B26" stopOpacity="0.34" />
              <Stop offset="45%" stopColor="#8F5E0F" stopOpacity="0.14" />
              <Stop offset="100%" stopColor="#090806" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Rect x="0" y="0" width="400" height="860" fill="#090806" />
          <Rect x="0" y="0" width="400" height="520" fill="url(#moneyTopGlow)" />
        </Svg>
      </View>

      <SafeAreaView style={styles.safeArea} edges={["top"]}>
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <ScrollView
            ref={scrollRef}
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
              <Text style={styles.screenTitle}>
                {editing ? "Edit Transaction" : "Add Transaction"}
              </Text>
              <View style={styles.monthPill}>
                <Text style={styles.monthPillText}>{monthLabel}</Text>
              </View>
            </View>

            {/* Hero Amount + Income / Expense Card */}
            <Pressable
              onPress={() => amountInputRef.current?.focus()}
              accessible={false}
              style={[styles.heroCard, amountFocused && styles.cardFocused]}
            >
              <View pointerEvents="none" style={styles.cardTopSheen} />
              <Text style={styles.microLabel}>
                {editing ? "EDITING AMOUNT" : "ENTER AMOUNT"}
              </Text>

              <View style={styles.amountInputRow}>
                <Text style={styles.currencySymbol}>₹</Text>
                <TextInput
                  ref={amountInputRef}
                  accessibilityLabel="Amount"
                  style={styles.heroAmountInput}
                  value={amount}
                  onChangeText={setAmount}
                  keyboardType="numeric"
                  placeholder="0"
                  placeholderTextColor="rgba(250, 246, 237, 0.25)"
                  selectionColor={darkGoldTheme.goldBright}
                  onFocus={() => setAmountFocused(true)}
                  onBlur={() => setAmountFocused(false)}
                />
              </View>

              <View style={styles.segmentWrap}>
                {(["income", "expense"] as const).map((itemType) => {
                  const active = type === itemType;
                  const isIncome = itemType === "income";
                  return (
                    <Pressable
                      key={itemType}
                      onPress={() => setType(itemType)}
                      accessibilityRole="button"
                      style={[
                        styles.segmentPill,
                        active && styles.segmentPillActive,
                      ]}
                    >
                      <View
                        style={[
                          styles.segmentIconCircle,
                          active
                            ? styles.segmentIconCircleActive
                            : styles.segmentIconCircleInactive,
                        ]}
                      >
                        <ArrowBadgeIcon
                          direction={isIncome ? "down" : "up"}
                          color={
                            active
                              ? darkGoldTheme.textOnGold
                              : isIncome
                                ? darkGoldTheme.goldBright
                                : darkGoldTheme.danger
                          }
                          size={12}
                        />
                      </View>
                      <Text
                        style={[
                          styles.segmentLabel,
                          active && styles.segmentLabelActive,
                        ]}
                      >
                        {capitalize(itemType)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </Pressable>

            {/* Description Card */}
            <View style={[styles.formSection, descFocused && styles.cardFocused]}>
              <Text style={styles.fieldLabel}>Title / Description</Text>
              <TextInput
                accessibilityLabel="Description"
                style={styles.textInput}
                value={description}
                onChangeText={setDescription}
                placeholder="e.g. Grocery store, Salary, Coffee..."
                placeholderTextColor={darkGoldTheme.textMuted}
                selectionColor={darkGoldTheme.goldBright}
                onFocus={() => setDescFocused(true)}
                onBlur={() => setDescFocused(false)}
              />
            </View>

            {/* Category Selector Card */}
            <View style={styles.formSection}>
              <Text style={styles.fieldLabel}>Category</Text>
              <View style={styles.categoryWrap}>
                {categories.map((item) => {
                  const active = category === item;
                  return (
                    <Pressable
                      key={item}
                      onPress={() => setCategory(item)}
                      style={[styles.categoryChip, active && styles.categoryChipActive]}
                    >
                      <CategoryIcon
                        category={item}
                        color={active ? darkGoldTheme.textOnGold : darkGoldTheme.textSecondary}
                        size={14}
                      />
                      <Text
                        style={[
                          styles.categoryChipText,
                          active && styles.categoryChipTextActive,
                        ]}
                      >
                        {capitalize(item)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* Voice Entry Bar */}
            <View style={[styles.voiceCard, listening && styles.cardFocused]}>
              <Pressable
                onPress={startVoiceEntry}
                accessibilityRole="button"
                style={({ pressed }) => [styles.voiceTrigger, pressed && { opacity: 0.8 }]}
              >
                <View style={[styles.voiceIconCircle, listening && styles.voiceIconCircleActive]}>
                  <TabIcon
                    name="mic"
                    color={listening ? darkGoldTheme.textOnGold : darkGoldTheme.goldBright}
                    size={17}
                  />
                </View>
                <View style={styles.voiceTextWrap}>
                  <Text style={styles.voiceTitle}>
                    {listening ? "Listening... tap to stop" : "Voice entry"}
                  </Text>
                  <Text style={styles.voiceSubtitle} numberOfLines={1}>
                    {voiceText || 'Try: "Spent 250 on lunch"'}
                  </Text>
                </View>
              </Pressable>

              {voiceText ? (
                <Pressable onPress={useVoiceText} style={styles.voiceApplyPill}>
                  <Text style={styles.voiceApplyText}>Apply</Text>
                </Pressable>
              ) : null}
            </View>

            <AuthError message={error} />

            {notice ? (
              <View style={styles.noticeBox}>
                <Text style={styles.noticeText}>{notice}</Text>
              </View>
            ) : null}

            <GoldButton
              label={editing ? "Save Changes" : `Add ${capitalize(type)}`}
              onPress={saveTransaction}
              loading={saving}
            />

            {editing ? (
              <Pressable onPress={resetForm} style={styles.cancelEditButton}>
                <Text style={styles.cancelEditText}>Cancel edit</Text>
              </Pressable>
            ) : null}

            {/* Credit Cards (Plaid Sandbox + Manual) */}
            <CreditCardsSection
              token={token}
              cards={cards}
              summary={cardSummary}
              plaidConfigured={plaidConfigured}
              busy={saving}
              onBusyChange={setSaving}
              onError={setError}
              onNotice={setNotice}
              onReload={load}
            />

            {/* Bank Statement Upload & Review */}
            <StatementSection
              token={token}
              statements={statements}
              busy={saving}
              onBusyChange={setSaving}
              onError={setError}
              onNotice={setNotice}
              onReload={load}
            />

            {/* Transaction History */}
            <View style={styles.historyHeader}>
              <Text style={styles.historyTitle}>Transactions</Text>
              <Text style={styles.historyCount}>{filtered.length} entries</Text>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filterRow}
            >
              {["all", "income", "expense", ...categories].map((item) => {
                const active = filter === item;
                return (
                  <Pressable
                    key={item}
                    onPress={() => setFilter(item)}
                    style={[styles.filterChip, active && styles.filterChipActive]}
                  >
                    <Text
                      style={[
                        styles.filterChipText,
                        active && styles.filterChipTextActive,
                      ]}
                    >
                      {capitalize(item)}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {loading && !refreshing ? (
              <View style={styles.loadingWrap}>
                <ActivityIndicator color={darkGoldTheme.goldBright} />
              </View>
            ) : null}

            <View style={styles.txList}>
              {filtered.map((item) => {
                const isExpense = item.type === "expense";
                const isEditingItem = editing?._id === item._id;
                return (
                  <View
                    key={item._id}
                    style={[styles.txCard, isEditingItem && styles.txCardEditing]}
                  >
                    <Pressable
                      onPress={() => edit(item)}
                      style={styles.txMain}
                      accessibilityRole="button"
                      accessibilityLabel={`Edit ${item.description || item.category}`}
                    >
                      <View style={styles.txIconBox}>
                        <CategoryIcon
                          category={isExpense ? item.category : "income"}
                          color={isExpense ? darkGoldTheme.goldBright : "#F3CD6D"}
                          size={18}
                        />
                      </View>
                      <View style={styles.txMeta}>
                        <Text style={styles.txTitle} numberOfLines={1}>
                          {item.description?.trim() || capitalize(item.category)}
                        </Text>
                        <Text style={styles.txSub}>
                          {capitalize(item.category)} •{" "}
                          {new Date(item.date).toLocaleDateString("en-IN", {
                            day: "numeric",
                            month: "short",
                          })}
                        </Text>
                      </View>
                    </Pressable>

                    <View style={styles.txRight}>
                      <Text
                        style={[
                          styles.txAmount,
                          isExpense ? styles.txExpense : styles.txIncome,
                        ]}
                      >
                        {isExpense ? "-" : "+"}
                        {formatINR(item.amount)}
                      </Text>
                      <Pressable
                        onPress={() => remove(item)}
                        hitSlop={10}
                        accessibilityRole="button"
                        accessibilityLabel="Delete transaction"
                        style={styles.deleteBtn}
                      >
                        <TabIcon name="trash" color={darkGoldTheme.textMuted} size={15} />
                      </Pressable>
                    </View>
                  </View>
                );
              })}

              {!loading && filtered.length === 0 ? (
                <View style={styles.emptyCard}>
                  <Text style={styles.emptyTitle}>No transactions match this filter</Text>
                  <Text style={styles.emptySub}>
                    Add an entry above or switch filter chips to view more.
                  </Text>
                </View>
              ) : null}
            </View>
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
    fontSize: 24,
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
  heroCard: {
    backgroundColor: darkGoldTheme.card,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: darkGoldTheme.cardBorder,
    paddingVertical: 18,
    paddingHorizontal: 18,
    alignItems: "center",
    marginBottom: 12,
    overflow: "hidden",
  },
  cardFocused: {
    borderColor: darkGoldTheme.inputFocusBorder,
  },
  cardTopSheen: {
    position: "absolute",
    top: 0,
    left: 28,
    right: 28,
    height: 1,
    backgroundColor: "rgba(255, 226, 150, 0.20)",
  },
  microLabel: {
    color: darkGoldTheme.textMuted,
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 1.4,
  },
  amountInputRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 6,
    marginBottom: 16,
    width: "100%",
  },
  currencySymbol: {
    color: darkGoldTheme.goldBright,
    fontSize: 32,
    fontWeight: "800",
    marginRight: 4,
  },
  heroAmountInput: {
    color: darkGoldTheme.textPrimary,
    fontSize: 42,
    fontWeight: "800",
    letterSpacing: -1,
    minWidth: 64,
    textAlign: "center",
    paddingVertical: 0,
  },
  segmentWrap: {
    flexDirection: "row",
    width: "100%",
    backgroundColor: "rgba(10, 8, 5, 0.72)",
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: "rgba(218, 168, 66, 0.16)",
    padding: 4,
    gap: 6,
  },
  segmentPill: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 10,
    borderRadius: radii.pill,
  },
  segmentPillActive: {
    backgroundColor: darkGoldTheme.goldBright,
  },
  segmentIconCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  segmentIconCircleActive: {
    backgroundColor: "rgba(20, 15, 5, 0.16)",
  },
  segmentIconCircleInactive: {
    backgroundColor: "rgba(255, 248, 228, 0.08)",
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
  formSection: {
    backgroundColor: darkGoldTheme.card,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: darkGoldTheme.cardBorder,
    paddingHorizontal: 16,
    paddingVertical: 14,
    marginBottom: 12,
  },
  fieldLabel: {
    color: darkGoldTheme.textMuted,
    fontSize: 12,
    fontWeight: "600",
    marginBottom: 8,
  },
  textInput: {
    color: darkGoldTheme.textPrimary,
    fontSize: 15,
    fontWeight: "600",
    paddingVertical: 2,
  },
  categoryWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  categoryChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radii.pill,
    backgroundColor: "rgba(255, 248, 228, 0.05)",
    borderWidth: 1,
    borderColor: darkGoldTheme.inputBorder,
  },
  categoryChipActive: {
    backgroundColor: darkGoldTheme.goldBright,
    borderColor: "#FBE6A2",
  },
  categoryChipText: {
    color: darkGoldTheme.textSecondary,
    fontSize: 13,
    fontWeight: "600",
  },
  categoryChipTextActive: {
    color: darkGoldTheme.textOnGold,
    fontWeight: "800",
  },
  voiceCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: darkGoldTheme.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: darkGoldTheme.cardBorder,
    padding: 12,
    marginBottom: 12,
    gap: 10,
  },
  voiceTrigger: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  voiceIconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "rgba(229, 184, 75, 0.14)",
    borderWidth: 1,
    borderColor: "rgba(229, 184, 75, 0.28)",
    alignItems: "center",
    justifyContent: "center",
  },
  voiceIconCircleActive: {
    backgroundColor: darkGoldTheme.goldBright,
    borderColor: "#FBE6A2",
  },
  voiceTextWrap: {
    flex: 1,
  },
  voiceTitle: {
    color: darkGoldTheme.textPrimary,
    fontSize: 14,
    fontWeight: "700",
  },
  voiceSubtitle: {
    color: darkGoldTheme.textMuted,
    fontSize: 12,
    marginTop: 2,
  },
  voiceApplyPill: {
    backgroundColor: darkGoldTheme.goldBright,
    borderRadius: radii.pill,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  voiceApplyText: {
    color: darkGoldTheme.textOnGold,
    fontSize: 12,
    fontWeight: "800",
  },
  cancelEditButton: {
    alignSelf: "center",
    marginTop: 12,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  cancelEditText: {
    color: darkGoldTheme.textSecondary,
    fontSize: 13,
    fontWeight: "700",
  },
  noticeBox: {
    backgroundColor: "rgba(229, 184, 75, 0.12)",
    borderWidth: 1,
    borderColor: "rgba(229, 184, 75, 0.32)",
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 12,
  },
  noticeText: {
    color: darkGoldTheme.goldBright,
    fontSize: 13,
    fontWeight: "600",
    textAlign: "center",
  },
  historyHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: spacing.lg,
    marginBottom: 10,
  },
  historyTitle: {
    color: darkGoldTheme.textPrimary,
    fontSize: 19,
    fontWeight: "800",
    letterSpacing: -0.3,
  },
  historyCount: {
    color: darkGoldTheme.textMuted,
    fontSize: 12,
    fontWeight: "600",
  },
  filterRow: {
    gap: 8,
    paddingBottom: 12,
  },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: radii.pill,
    backgroundColor: "rgba(22, 18, 11, 0.92)",
    borderWidth: 1,
    borderColor: darkGoldTheme.cardBorder,
  },
  filterChipActive: {
    backgroundColor: darkGoldTheme.goldBright,
    borderColor: "#FBE6A2",
  },
  filterChipText: {
    color: darkGoldTheme.textSecondary,
    fontSize: 13,
    fontWeight: "600",
  },
  filterChipTextActive: {
    color: darkGoldTheme.textOnGold,
    fontWeight: "800",
  },
  loadingWrap: {
    paddingVertical: 16,
    alignItems: "center",
  },
  txList: {
    gap: 10,
  },
  txCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(20, 16, 10, 0.92)",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "rgba(218, 168, 66, 0.14)",
    padding: 13,
    gap: 10,
  },
  txCardEditing: {
    borderColor: darkGoldTheme.goldBright,
    backgroundColor: "rgba(32, 24, 11, 0.95)",
  },
  txMain: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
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
  txRight: {
    alignItems: "flex-end",
    gap: 6,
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
  deleteBtn: {
    padding: 2,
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
});
