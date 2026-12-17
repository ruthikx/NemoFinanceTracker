import { type ComponentRef, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Svg, {
  Circle,
  Defs,
  Line,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from "react-native-svg";
import {
  createManualCard,
  createPlaidLinkToken,
  deleteCard,
  exchangePlaidPublicToken,
  formatCardMoney,
  isPlaidNativeAvailable,
  openPlaidCardLink,
  syncPlaidCard,
  updateManualCard,
  type CreditCardRecord,
  type CreditCardSummary,
} from "../api/cards";
import { AuthError } from "./AuthUI";
import { TabIcon } from "./GoldIcons";
import { darkGoldTheme, radii, spacing } from "../theme/theme";

type CreditCardsSectionProps = {
  token: string | null;
  cards: CreditCardRecord[];
  summary: CreditCardSummary;
  plaidConfigured: boolean;
  busy: boolean;
  onBusyChange: (busy: boolean) => void;
  onError: (message: string) => void;
  onNotice: (message: string) => void;
  onReload: () => Promise<void>;
};

type AddMode = "plaid" | "manual";
type ManualStep = "identity" | "billing";
type CardNetwork = "Visa" | "Mastercard" | "RuPay" | "Other";
type FocusedField =
  | "name"
  | "issuer"
  | "mask"
  | "balance"
  | "limit"
  | "dueDay"
  | "apr"
  | null;

const CARD_NETWORKS: readonly CardNetwork[] = ["Visa", "Mastercard", "RuPay", "Other"];

function inferNetwork(card?: CreditCardRecord | null): CardNetwork {
  if (!card) return "Mastercard";
  const text = `${card.name} ${card.officialName ?? ""} ${card.issuer}`.toLowerCase();
  if (text.includes("visa")) return "Visa";
  if (text.includes("rupay")) return "RuPay";
  if (text.includes("master")) return "Mastercard";
  return "Other";
}

function CardNetworkEmblem({ network }: { network: CardNetwork }) {
  if (network === "Mastercard") {
    return (
      <Svg width={34} height={22} viewBox="0 0 34 22" fill="none">
        <Circle cx="12" cy="11" r="9" fill="#FAF6ED" fillOpacity={0.94} />
        <Circle
          cx="22"
          cy="11"
          r="8.2"
          stroke="#FAF6ED"
          strokeWidth={1.6}
          fill="#ECC25A"
          fillOpacity={0.28}
        />
      </Svg>
    );
  }
  if (network === "Visa") {
    return (
      <View style={styles.networkWordBadge}>
        <Text style={styles.networkVisaText}>VISA</Text>
      </View>
    );
  }
  if (network === "RuPay") {
    return (
      <View style={styles.networkWordBadge}>
        <Text style={styles.networkRupayText}>RuPay</Text>
      </View>
    );
  }
  return (
    <Svg width={28} height={22} viewBox="0 0 28 22" fill="none">
      <Rect
        x="2"
        y="3"
        width="24"
        height="16"
        rx="3.5"
        stroke="#FAF6ED"
        strokeWidth={1.6}
        fill="#FAF6ED"
        fillOpacity={0.14}
      />
      <Path d="M2 8.5h24" stroke="#FAF6ED" strokeWidth={1.5} />
    </Svg>
  );
}

function CardChipIcon() {
  return (
    <Svg width={36} height={27} viewBox="0 0 36 27" fill="none">
      <Defs>
        <LinearGradient id="chipGold" x1="0%" y1="0%" x2="100%" y2="100%">
          <Stop offset="0%" stopColor="#FCE7A2" />
          <Stop offset="55%" stopColor="#DDA83D" />
          <Stop offset="100%" stopColor="#9B6C16" />
        </LinearGradient>
      </Defs>
      <Rect
        x="1"
        y="1"
        width="34"
        height="25"
        rx="5"
        fill="url(#chipGold)"
        stroke="#5C3D07"
        strokeWidth={1}
      />
      <Path
        d="M1 9.5h11M24 9.5h11M1 17.5h11M24 17.5h11M12 1v25M24 1v25"
        stroke="#5C3D07"
        strokeOpacity={0.55}
        strokeWidth={1}
      />
      <Rect
        x="12"
        y="8.5"
        width="12"
        height="10"
        rx="2"
        stroke="#5C3D07"
        strokeOpacity={0.55}
        strokeWidth={1}
      />
    </Svg>
  );
}

function PreviewCreditCard({
  network,
  name,
  issuer,
  mask,
  currency,
  creditLimit,
  currentBalance,
  dueDayOfMonth,
  mode,
}: {
  network: CardNetwork;
  name: string;
  issuer: string;
  mask: string;
  currency: "INR" | "USD";
  creditLimit: string;
  currentBalance: string;
  dueDayOfMonth: string;
  mode: AddMode;
}) {
  const cleanMask = mask.replace(/\D/g, "").slice(0, 4);
  const displayMask = cleanMask.padEnd(4, "•");
  const parsedLimit = Number(creditLimit.replace(/,/g, ""));
  const parsedBal = Number(currentBalance.replace(/,/g, ""));
  const parsedDue = Number(dueDayOfMonth.trim());

  const rightStatLabel =
    parsedLimit > 0 ? "Limit" : parsedDue >= 1 && parsedDue <= 31 ? "Due Day" : "Balance";
  const rightStatValue =
    parsedLimit > 0
      ? formatCardMoney(parsedLimit, currency)
      : parsedDue >= 1 && parsedDue <= 31
        ? `Day ${parsedDue}`
        : Number.isFinite(parsedBal) && parsedBal > 0
          ? formatCardMoney(parsedBal, currency)
          : currency === "INR"
            ? "₹0"
            : "$0";

  const gradStops =
    network === "Visa"
      ? ["#33240B", "#7E5313", "#CFA038"]
      : network === "RuPay"
        ? ["#2C1E09", "#895811", "#E3B34C"]
        : network === "Other"
          ? ["#241C0F", "#6B4A14", "#B88424"]
          : ["#3A2609", "#9B6616", "#E8B94E"];

  return (
    <View style={styles.cardStackWrap}>
      {/* Subtle stacked depth layers peeking behind the top edge */}
      <View pointerEvents="none" style={styles.stackedCardFar} />
      <View pointerEvents="none" style={styles.stackedCardNear} />

      <View style={styles.previewCard}>
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <Svg width="100%" height="100%" viewBox="0 0 340 190" preserveAspectRatio="none">
            <Defs>
              <LinearGradient id="cardSurface" x1="0%" y1="0%" x2="100%" y2="100%">
                <Stop offset="0%" stopColor={gradStops[0]} />
                <Stop offset="52%" stopColor={gradStops[1]} />
                <Stop offset="100%" stopColor={gradStops[2]} />
              </LinearGradient>
              <RadialGradient id="cardSheen" cx="82%" cy="18%" r="60%">
                <Stop offset="0%" stopColor="#FFF2C6" stopOpacity="0.32" />
                <Stop offset="60%" stopColor="#ECC25A" stopOpacity="0.08" />
                <Stop offset="100%" stopColor="#000000" stopOpacity="0" />
              </RadialGradient>
            </Defs>
            <Rect x="0" y="0" width="340" height="190" fill="url(#cardSurface)" />
            <Rect x="0" y="0" width="340" height="190" fill="url(#cardSheen)" />
            {/* Subtle diagonal metallic texture lines */}
            {Array.from({ length: 18 }).map((_, idx) => {
              const x = idx * 24 - 60;
              return (
                <Line
                  key={idx}
                  x1={x}
                  y1={190}
                  x2={x + 150}
                  y2={0}
                  stroke="#FFF7DB"
                  strokeOpacity={0.055}
                  strokeWidth={1.2}
                />
              );
            })}
          </Svg>
        </View>

        <View pointerEvents="none" style={styles.previewCardTopEdge} />

        <View style={styles.previewTopRow}>
          <CardNetworkEmblem network={network} />
          <View style={styles.previewTag}>
            <Text style={styles.previewTagText}>
              {mode === "plaid" ? "PLAID LINK" : `${currency === "INR" ? "₹" : "$"} ${currency}`}
            </Text>
          </View>
        </View>

        <Text style={styles.previewNumber} numberOfLines={1}>
          {mode === "plaid"
            ? "••••   ••••   ••••   AUTO"
            : `••••   ••••   ••••   ${displayMask}`}
        </Text>

        <View style={styles.previewBottomRow}>
          <View style={styles.previewMetaColWide}>
            <Text style={styles.previewMetaLabel}>
              {issuer.trim() ? issuer.trim() : "Card Name"}
            </Text>
            <Text style={styles.previewMetaValue} numberOfLines={1}>
              {name.trim() || (mode === "plaid" ? "Bank Sync Card" : "Your Card Name")}
            </Text>
          </View>

          <View style={styles.previewMetaCol}>
            <Text style={styles.previewMetaLabel}>{rightStatLabel}</Text>
            <Text style={styles.previewMetaValue} numberOfLines={1}>
              {mode === "plaid" ? "Auto Sync" : rightStatValue}
            </Text>
          </View>

          <CardChipIcon />
        </View>
      </View>
    </View>
  );
}

function formatDueDate(iso?: string, dueDay?: number): string | null {
  if (iso) {
    const parsed = new Date(iso);
    if (!Number.isNaN(parsed.getTime())) {
      return `Due ${parsed.toLocaleDateString("en-IN", { day: "numeric", month: "short" })}`;
    }
  }
  if (typeof dueDay === "number" && dueDay >= 1 && dueDay <= 31) {
    return `Due day ${dueDay}`;
  }
  return null;
}

export function CreditCardsSection({
  token,
  cards,
  summary,
  plaidConfigured,
  busy,
  onBusyChange,
  onError,
  onNotice,
  onReload,
}: CreditCardsSectionProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [mode, setMode] = useState<AddMode>("manual");
  const [manualStep, setManualStep] = useState<ManualStep>("identity");
  const [network, setNetwork] = useState<CardNetwork>("Mastercard");
  const [typeMenuOpen, setTypeMenuOpen] = useState(false);
  const [modeMenuOpen, setModeMenuOpen] = useState(false);
  const [showDueHint, setShowDueHint] = useState(false);
  const [focusedField, setFocusedField] = useState<FocusedField>(null);
  const [editingCard, setEditingCard] = useState<CreditCardRecord | null>(null);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [modalBusy, setModalBusy] = useState(false);
  const [modalError, setModalError] = useState("");

  const [name, setName] = useState("");
  const [issuer, setIssuer] = useState("");
  const [mask, setMask] = useState("");
  const [currency, setCurrency] = useState<"INR" | "USD">("INR");
  const [currentBalance, setCurrentBalance] = useState("");
  const [creditLimit, setCreditLimit] = useState("");
  const [dueDayOfMonth, setDueDayOfMonth] = useState("");
  const [apr, setApr] = useState("");

  const nameRef = useRef<ComponentRef<typeof TextInput>>(null);
  const issuerRef = useRef<ComponentRef<typeof TextInput>>(null);
  const maskRef = useRef<ComponentRef<typeof TextInput>>(null);
  const balanceRef = useRef<ComponentRef<typeof TextInput>>(null);
  const limitRef = useRef<ComponentRef<typeof TextInput>>(null);
  const dueDayRef = useRef<ComponentRef<typeof TextInput>>(null);
  const aprRef = useRef<ComponentRef<typeof TextInput>>(null);

  const plaidNativeReady = isPlaidNativeAvailable();

  function openAddModal(initialMode: AddMode = "manual") {
    setEditingCard(null);
    setMode(initialMode);
    setManualStep("identity");
    setNetwork("Mastercard");
    setTypeMenuOpen(false);
    setModeMenuOpen(false);
    setShowDueHint(false);
    setFocusedField(null);
    setModalError("");
    setName("");
    setIssuer("");
    setMask("");
    setCurrency("INR");
    setCurrentBalance("");
    setCreditLimit("");
    setDueDayOfMonth("");
    setApr("");
    setModalOpen(true);
  }

  function openEditModal(card: CreditCardRecord) {
    setEditingCard(card);
    setMode("manual");
    setManualStep("identity");
    setNetwork(inferNetwork(card));
    setTypeMenuOpen(false);
    setModeMenuOpen(false);
    setShowDueHint(false);
    setFocusedField(null);
    setModalError("");
    setName(card.name);
    setIssuer(card.issuer ?? "");
    setMask(card.mask ?? "");
    setCurrency(card.currency === "USD" ? "USD" : "INR");
    setCurrentBalance(String(card.currentBalance ?? 0));
    setCreditLimit(card.creditLimit ? String(card.creditLimit) : "");
    setDueDayOfMonth(card.dueDayOfMonth ? String(card.dueDayOfMonth) : "");
    setApr(typeof card.apr === "number" ? String(card.apr) : "");
    setModalOpen(true);
  }

  function closeModal() {
    if (modalBusy) return;
    setModalOpen(false);
    setEditingCard(null);
    setTypeMenuOpen(false);
    setModeMenuOpen(false);
    setFocusedField(null);
    setModalError("");
  }

  function validateIdentityFields(): boolean {
    if (!name.trim()) {
      setModalError("Enter a card name (e.g. HDFC Millennia).");
      return false;
    }
    const cleanMask = mask.trim();
    if (cleanMask && !/^\d{4}$/.test(cleanMask)) {
      setModalError("Last 4 digits must be exactly 4 numbers.");
      return false;
    }
    setModalError("");
    return true;
  }

  function handleNextStep() {
    setTypeMenuOpen(false);
    setModeMenuOpen(false);
    if (!validateIdentityFields()) return;
    setFocusedField(null);
    setManualStep("billing");
  }

  async function handlePlaidLink() {
    if (!token || modalBusy || busy) return;
    setModalError("");
    onError("");
    onNotice("");
    setModalBusy(true);
    try {
      const { linkToken } = await createPlaidLinkToken(token);
      setModalOpen(false);
      const success = await openPlaidCardLink(linkToken);
      if (!success) {
        return;
      }
      onBusyChange(true);
      const exchanged = await exchangePlaidPublicToken(
        {
          publicToken: success.publicToken,
          institution: success.metadata.institution
            ? {
                id: success.metadata.institution.id,
                name: success.metadata.institution.name,
              }
            : undefined,
        },
        token,
      );
      await onReload();
      onNotice(
        exchanged.addedTransactions > 0
          ? `Linked ${exchanged.cards.length} card(s) and imported ${exchanged.addedTransactions} transactions.`
          : `Linked ${exchanged.cards.length} credit card(s) via Plaid Sandbox.`,
      );
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "Could not link credit card";
      if (modalOpen) {
        setModalError(message);
      } else {
        onError(message);
      }
    } finally {
      setModalBusy(false);
      onBusyChange(false);
    }
  }

  async function handleSaveManual() {
    if (!token || modalBusy) return;
    const trimmedName = name.trim();
    if (!trimmedName) {
      setModalError("Enter a card name (e.g. HDFC Millennia).");
      return;
    }
    const cleanMask = mask.trim();
    if (cleanMask && !/^\d{4}$/.test(cleanMask)) {
      setModalError("Last 4 digits must be exactly 4 numbers.");
      return;
    }
    const parsedBalance = currentBalance.trim() ? Number(currentBalance.replace(/,/g, "")) : 0;
    const parsedLimit = creditLimit.trim() ? Number(creditLimit.replace(/,/g, "")) : 0;
    if (!Number.isFinite(parsedBalance) || parsedBalance < 0) {
      setModalError("Enter a valid non-negative balance.");
      return;
    }
    if (!Number.isFinite(parsedLimit) || parsedLimit < 0) {
      setModalError("Enter a valid non-negative credit limit.");
      return;
    }

    let parsedDueDay: number | undefined;
    if (dueDayOfMonth.trim()) {
      const d = Number(dueDayOfMonth.trim());
      if (!Number.isInteger(d) || d < 1 || d > 31) {
        setModalError("Due day must be between 1 and 31.");
        return;
      }
      parsedDueDay = d;
    }

    let parsedApr: number | undefined;
    if (apr.trim()) {
      const a = Number(apr.trim());
      if (!Number.isFinite(a) || a < 0 || a > 100) {
        setModalError("APR must be between 0 and 100.");
        return;
      }
      parsedApr = a;
    }

    setModalBusy(true);
    setModalError("");
    onError("");
    onNotice("");
    try {
      const payload = {
        name: trimmedName,
        issuer: issuer.trim(),
        ...(cleanMask ? { mask: cleanMask } : {}),
        currency,
        currentBalance: parsedBalance,
        creditLimit: parsedLimit,
        ...(parsedDueDay !== undefined ? { dueDayOfMonth: parsedDueDay } : {}),
        ...(parsedApr !== undefined ? { apr: parsedApr } : {}),
      };

      if (editingCard) {
        await updateManualCard(editingCard._id, payload, token);
        onNotice(`Updated ${trimmedName}.`);
      } else {
        await createManualCard(payload, token);
        onNotice(`Added ${trimmedName}.`);
      }
      setModalOpen(false);
      setEditingCard(null);
      await onReload();
    } catch (reason) {
      setModalError(reason instanceof Error ? reason.message : "Could not save credit card");
    } finally {
      setModalBusy(false);
    }
  }

  async function handleSync(card: CreditCardRecord) {
    if (!token || syncingId || busy) return;
    setSyncingId(card._id);
    onError("");
    onNotice("");
    try {
      const res = await syncPlaidCard(card._id, token);
      await onReload();
      onNotice(
        res.addedTransactions > 0
          ? `Synced ${card.name} and imported ${res.addedTransactions} new transactions.`
          : `Synced ${card.name} balances.`,
      );
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : "Could not sync credit card");
    } finally {
      setSyncingId(null);
    }
  }

  function confirmRemove(card: CreditCardRecord) {
    if (!token) return;
    Alert.alert(
      "Remove credit card",
      `Remove "${card.name}"${card.mask ? ` (•••• ${card.mask})` : ""}?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Remove",
          style: "destructive",
          onPress: async () => {
            onBusyChange(true);
            onError("");
            try {
              await deleteCard(card._id, token);
              await onReload();
            } catch (reason) {
              onError(reason instanceof Error ? reason.message : "Could not remove card");
            } finally {
              onBusyChange(false);
            }
          },
        },
      ],
    );
  }

  const primaryCurrency = cards[0]?.currency ?? "INR";

  return (
    <View style={styles.sectionWrap}>
      <View style={styles.sectionTop}>
        <Text style={styles.sectionTitle}>Credit Cards</Text>
        <Pressable
          onPress={() => openAddModal("manual")}
          disabled={busy}
          style={({ pressed }) => [styles.addPill, pressed && { opacity: 0.8 }]}
          accessibilityRole="button"
          accessibilityLabel="Add Credit Card"
        >
          <Text style={styles.addPillText}>+ Add Card</Text>
        </Pressable>
      </View>

      {cards.length > 0 ? (
        <View style={styles.summaryStrip}>
          <View style={styles.summaryCell}>
            <Text style={styles.summaryLabel}>TOTAL BALANCE</Text>
            <Text style={styles.summaryValue}>
              {formatCardMoney(summary.totalBalance, primaryCurrency)}
            </Text>
          </View>
          <View style={styles.summaryDivider} />
          <View style={styles.summaryCell}>
            <Text style={styles.summaryLabel}>TOTAL LIMIT</Text>
            <Text style={styles.summaryValue}>
              {summary.totalLimit > 0
                ? formatCardMoney(summary.totalLimit, primaryCurrency)
                : "Not set"}
            </Text>
          </View>
          {summary.utilizationPercent !== null ? (
            <View
              style={[
                styles.utilBadge,
                summary.utilizationPercent >= 75 && styles.utilBadgeDanger,
              ]}
            >
              <Text
                style={[
                  styles.utilBadgeText,
                  summary.utilizationPercent >= 75 && styles.utilBadgeTextDanger,
                ]}
              >
                {summary.utilizationPercent}% used
              </Text>
            </View>
          ) : null}
        </View>
      ) : (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>No credit cards added yet</Text>
          <Text style={styles.emptySub}>
            Connect a card via Plaid Sandbox or add your Indian/global card manually to track
            balances, limits, and due dates.
          </Text>
          <View style={styles.emptyActions}>
            <Pressable
              onPress={() => openAddModal("plaid")}
              style={({ pressed }) => [styles.secondaryBtn, pressed && { opacity: 0.8 }]}
            >
              <Text style={styles.secondaryBtnText}>Link via Plaid</Text>
            </Pressable>
            <Pressable
              onPress={() => openAddModal("manual")}
              style={({ pressed }) => [styles.goldGhostBtn, pressed && { opacity: 0.8 }]}
            >
              <Text style={styles.goldGhostBtnText}>Add Manually</Text>
            </Pressable>
          </View>
        </View>
      )}

      <View style={styles.cardList}>
        {cards.map((card) => {
          const util = card.utilizationPercent;
          const barWidth = util !== null ? Math.min(100, Math.max(4, util)) : 0;
          const highUtil = util !== null && util >= 75;
          const dueLabel = formatDueDate(card.nextPaymentDueDate, card.dueDayOfMonth);
          const isSyncing = syncingId === card._id;

          return (
            <View key={card._id} style={styles.cardItem}>
              <View style={styles.cardHeader}>
                <View style={styles.cardTitleWrap}>
                  <Text style={styles.cardName} numberOfLines={1}>
                    {card.name}
                  </Text>
                  <Text style={styles.cardMeta} numberOfLines={1}>
                    {[card.issuer || null, card.mask ? `•••• ${card.mask}` : null]
                      .filter(Boolean)
                      .join(" • ") || (card.source === "plaid" ? "Plaid Linked" : "Manual Card")}
                  </Text>
                </View>

                <View style={styles.headerActions}>
                  <View
                    style={[
                      styles.sourceBadge,
                      card.source === "plaid" ? styles.plaidBadge : styles.manualBadge,
                    ]}
                  >
                    <Text
                      style={[
                        styles.sourceBadgeText,
                        card.source === "plaid" ? styles.plaidBadgeText : styles.manualBadgeText,
                      ]}
                    >
                      {card.source === "plaid" ? "Plaid" : "Manual"}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => confirmRemove(card)}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${card.name}`}
                  >
                    <TabIcon name="trash" color={darkGoldTheme.textMuted} size={15} />
                  </Pressable>
                </View>
              </View>

              <View style={styles.balanceRow}>
                <View>
                  <Text style={styles.balanceLabel}>Current Balance</Text>
                  <Text style={styles.balanceAmount}>
                    {formatCardMoney(card.currentBalance, card.currency)}
                  </Text>
                </View>
                <View style={styles.limitCol}>
                  <Text style={styles.balanceLabel}>Credit Limit</Text>
                  <Text style={styles.limitAmount}>
                    {card.creditLimit > 0
                      ? formatCardMoney(card.creditLimit, card.currency)
                      : "—"}
                  </Text>
                </View>
              </View>

              {util !== null ? (
                <View style={styles.progressWrap}>
                  <View style={styles.progressTrack}>
                    <View
                      style={[
                        styles.progressFill,
                        { width: `${barWidth}%` },
                        highUtil && styles.progressFillDanger,
                      ]}
                    />
                  </View>
                  <Text style={[styles.utilText, highUtil && styles.utilTextDanger]}>
                    {util}% utilization
                    {card.availableCredit !== null
                      ? ` • ${formatCardMoney(card.availableCredit, card.currency)} avail.`
                      : ""}
                  </Text>
                </View>
              ) : null}

              <View style={styles.cardFooter}>
                <View style={styles.footerInfoRow}>
                  {dueLabel ? <Text style={styles.footerPill}>{dueLabel}</Text> : null}
                  {typeof card.minimumPaymentDue === "number" ? (
                    <Text style={styles.footerPill}>
                      Min {formatCardMoney(card.minimumPaymentDue, card.currency)}
                    </Text>
                  ) : null}
                  {typeof card.apr === "number" ? (
                    <Text style={styles.footerPill}>{card.apr}% APR</Text>
                  ) : null}
                </View>

                {card.source === "plaid" ? (
                  <Pressable
                    onPress={() => void handleSync(card)}
                    disabled={isSyncing || busy}
                    style={({ pressed }) => [styles.actionPill, pressed && { opacity: 0.8 }]}
                  >
                    {isSyncing ? (
                      <ActivityIndicator size="small" color={darkGoldTheme.goldBright} />
                    ) : (
                      <Text style={styles.actionPillText}>Sync</Text>
                    )}
                  </Pressable>
                ) : (
                  <Pressable
                    onPress={() => openEditModal(card)}
                    disabled={busy}
                    style={({ pressed }) => [styles.actionPill, pressed && { opacity: 0.8 }]}
                  >
                    <Text style={styles.actionPillText}>Edit</Text>
                  </Pressable>
                )}
              </View>
            </View>
          );
        })}
      </View>

      <Modal
        visible={modalOpen}
        transparent
        animationType="fade"
        onRequestClose={closeModal}
      >
        <View style={styles.modalBackdrop}>
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <Svg width="100%" height="100%" viewBox="0 0 400 860" preserveAspectRatio="xMidYMid slice">
              <Defs>
                <RadialGradient id="cardModalGlow" cx="50%" cy="28%" r="54%">
                  <Stop offset="0%" stopColor="#D99B26" stopOpacity="0.28" />
                  <Stop offset="50%" stopColor="#6D470A" stopOpacity="0.10" />
                  <Stop offset="100%" stopColor="#090806" stopOpacity="0" />
                </RadialGradient>
              </Defs>
              <Rect x="0" y="0" width="400" height="860" fill="url(#cardModalGlow)" />
            </Svg>
          </View>

          <SafeAreaView style={styles.modalSafe}>
            <KeyboardAvoidingView
              behavior={Platform.OS === "ios" ? "padding" : "height"}
              style={styles.modalFlex}
            >
              <ScrollView
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={styles.modalScrollContent}
              >
                <View style={styles.modalStage}>
                  {/* Top action strip above the stacked card */}
                  <View style={styles.stageTopBar}>
                    <Text style={styles.stageEyebrow}>
                      {editingCard ? "EDIT CARD" : mode === "plaid" ? "PLAID SANDBOX" : "NEW CARD"}
                    </Text>
                    <Pressable
                      onPress={closeModal}
                      hitSlop={10}
                      style={({ pressed }) => [styles.stageClosePill, pressed && { opacity: 0.75 }]}
                      accessibilityRole="button"
                      accessibilityLabel="Close add card dialog"
                    >
                      <Text style={styles.stageCloseText}>Close</Text>
                    </Pressable>
                  </View>

                  {/* Stacked Card Preview overlapping the Details Container */}
                  <PreviewCreditCard
                    network={network}
                    name={name}
                    issuer={issuer}
                    mask={mask}
                    currency={currency}
                    creditLimit={creditLimit}
                    currentBalance={currentBalance}
                    dueDayOfMonth={dueDayOfMonth}
                    mode={editingCard ? "manual" : mode}
                  />

                  {/* Elevated Details Panel */}
                  <View style={styles.detailsPanel}>
                    {/* Header: Mode selector ("Details ▾") + Step Bars ("— ━━━ —") */}
                    <View style={styles.detailsHeaderRow}>
                      <Pressable
                        onPress={() => {
                          if (!editingCard) {
                            setTypeMenuOpen(false);
                            setModeMenuOpen((prev) => !prev);
                          }
                        }}
                        disabled={Boolean(editingCard)}
                        style={styles.detailsTitleBtn}
                        accessibilityRole="button"
                      >
                        <Text style={styles.detailsTitle}>
                          {editingCard
                            ? manualStep === "identity"
                              ? "Details"
                              : "Limits & Due"
                            : mode === "plaid"
                              ? "Plaid Link"
                              : manualStep === "identity"
                                ? "Details"
                                : "Limits & Due"}
                        </Text>
                        {!editingCard ? (
                          <Svg width={14} height={14} viewBox="0 0 24 24" fill="none">
                            <Path
                              d={modeMenuOpen ? "M6 15l6-6 6 6" : "M6 9l6 6 6-6"}
                              stroke={darkGoldTheme.goldBright}
                              strokeWidth={2.2}
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </Svg>
                        ) : null}
                      </Pressable>

                      {/* Horizontal Step Bars matching reference indicator */}
                      <View style={styles.stepBarsRow}>
                        {!editingCard ? (
                          <>
                            <Pressable
                              hitSlop={8}
                              onPress={() => {
                                setMode("plaid");
                                setTypeMenuOpen(false);
                                setModeMenuOpen(false);
                                setModalError("");
                              }}
                              accessibilityLabel="Plaid Link step"
                              style={styles.stepBarTouch}
                            >
                              <View
                                style={[
                                  styles.stepBar,
                                  mode === "plaid" && styles.stepBarActive,
                                ]}
                              />
                            </Pressable>
                            <Pressable
                              hitSlop={8}
                              onPress={() => {
                                setMode("manual");
                                setManualStep("identity");
                                setTypeMenuOpen(false);
                                setModeMenuOpen(false);
                                setModalError("");
                              }}
                              accessibilityLabel="Card Details step"
                              style={styles.stepBarTouch}
                            >
                              <View
                                style={[
                                  styles.stepBar,
                                  mode === "manual" &&
                                    manualStep === "identity" &&
                                    styles.stepBarActive,
                                ]}
                              />
                            </Pressable>
                            <Pressable
                              hitSlop={8}
                              onPress={() => {
                                if (mode === "manual" && manualStep === "identity" && name.trim()) {
                                  handleNextStep();
                                  return;
                                }
                                setMode("manual");
                                setManualStep("billing");
                                setTypeMenuOpen(false);
                                setModeMenuOpen(false);
                                setModalError("");
                              }}
                              accessibilityLabel="Limits and Billing step"
                              style={styles.stepBarTouch}
                            >
                              <View
                                style={[
                                  styles.stepBar,
                                  mode === "manual" &&
                                    manualStep === "billing" &&
                                    styles.stepBarActive,
                                ]}
                              />
                            </Pressable>
                          </>
                        ) : (
                          <>
                            <Pressable
                              hitSlop={8}
                              onPress={() => {
                                setManualStep("identity");
                                setTypeMenuOpen(false);
                                setModalError("");
                              }}
                              style={styles.stepBarTouch}
                            >
                              <View
                                style={[
                                  styles.stepBar,
                                  manualStep === "identity" && styles.stepBarActive,
                                ]}
                              />
                            </Pressable>
                            <Pressable
                              hitSlop={8}
                              onPress={() => {
                                if (manualStep === "identity") {
                                  handleNextStep();
                                } else {
                                  setManualStep("billing");
                                }
                              }}
                              style={styles.stepBarTouch}
                            >
                              <View
                                style={[
                                  styles.stepBar,
                                  manualStep === "billing" && styles.stepBarActive,
                                ]}
                              />
                            </Pressable>
                          </>
                        )}
                      </View>
                    </View>

                    {/* Quick Mode Selector Popover (Manual vs Plaid) */}
                    {modeMenuOpen && !editingCard ? (
                      <View style={styles.modePopover}>
                        {(
                          [
                            { key: "manual", label: "Manual Card", sub: "Enter card & limit" },
                            { key: "plaid", label: "Plaid Sandbox", sub: "Auto-sync bank card" },
                          ] as const
                        ).map((item) => {
                          const active = mode === item.key;
                          return (
                            <Pressable
                              key={item.key}
                              onPress={() => {
                                setMode(item.key);
                                setModeMenuOpen(false);
                                setModalError("");
                              }}
                              style={[
                                styles.popoverOption,
                                active && styles.popoverOptionActive,
                              ]}
                            >
                              <Text
                                style={[
                                  styles.popoverOptionText,
                                  active && styles.popoverOptionTextActive,
                                ]}
                              >
                                {item.label}
                              </Text>
                              <Text style={styles.popoverOptionSub}>{item.sub}</Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    ) : null}

                    {/* Floating Card Type Popover (inspired by reference callout) */}
                    {typeMenuOpen && mode === "manual" && manualStep === "identity" ? (
                      <View style={styles.typePopover}>
                        {CARD_NETWORKS.map((item) => {
                          const active = network === item;
                          return (
                            <Pressable
                              key={item}
                              onPress={() => {
                                setNetwork(item);
                                setTypeMenuOpen(false);
                              }}
                              style={[
                                styles.typePopoverItem,
                                active && styles.typePopoverItemActive,
                              ]}
                            >
                              <Text
                                style={[
                                  styles.typePopoverText,
                                  active && styles.typePopoverTextActive,
                                ]}
                              >
                                {item}
                              </Text>
                              {active ? <View style={styles.typeActiveDot} /> : null}
                            </Pressable>
                          );
                        })}
                      </View>
                    ) : null}

                    {mode === "plaid" && !editingCard ? (
                      <View style={styles.plaidBody}>
                        <Text style={styles.plaidDesc}>
                          Automatically import card balances, limits, APR, due dates, and recent
                          purchases via Plaid Sandbox.
                        </Text>

                        <View style={styles.sandboxHintBox}>
                          <Text style={styles.sandboxHintTitle}>Sandbox Test Credentials</Text>
                          <Text style={styles.sandboxHintText}>
                            Institution: First Platypus Bank{"\n"}
                            Username: user_good • Password: user_good
                          </Text>
                        </View>

                        {!plaidConfigured ? (
                          <View style={styles.warnBox}>
                            <Text style={styles.warnText}>
                              Server needs PLAID_CLIENT_ID and PLAID_SECRET in server/.env. Switch
                              to Details to add a card manually.
                            </Text>
                          </View>
                        ) : null}

                        {!plaidNativeReady ? (
                          <View style={styles.warnBox}>
                            <Text style={styles.warnText}>
                              Plaid Link native SDK requires an Expo Dev Client build. In Expo Go or
                              Web, use Manual Card.
                            </Text>
                          </View>
                        ) : null}

                        <AuthError message={modalError} />
                      </View>
                    ) : manualStep === "identity" ? (
                      <View style={styles.inlineRows}>
                        {/* Row 1: Card Type Dropdown */}
                        <Pressable
                          onPress={() => {
                            setModeMenuOpen(false);
                            setFocusedField(null);
                            setTypeMenuOpen((prev) => !prev);
                          }}
                          style={[
                            styles.inlineRow,
                            typeMenuOpen && styles.inlineRowFocused,
                          ]}
                        >
                          <Text style={styles.inlineLabel}>Type</Text>
                          <View style={styles.inlineDropdownVal}>
                            <Text style={styles.inlineValueText}>{network}</Text>
                            <Svg width={12} height={12} viewBox="0 0 24 24" fill="none">
                              <Path
                                d="M6 9l6 6 6-6"
                                stroke={darkGoldTheme.goldBright}
                                strokeWidth={2.2}
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                            </Svg>
                          </View>
                        </Pressable>

                        {/* Row 2: Card Name */}
                        <Pressable
                          onPress={() => nameRef.current?.focus()}
                          style={[
                            styles.inlineRow,
                            focusedField === "name" && styles.inlineRowFocused,
                          ]}
                        >
                          <Text style={styles.inlineLabel}>Card Name *</Text>
                          <TextInput
                            ref={nameRef}
                            style={styles.inlineInput}
                            value={name}
                            onChangeText={setName}
                            onFocus={() => {
                              setTypeMenuOpen(false);
                              setModeMenuOpen(false);
                              setFocusedField("name");
                            }}
                            onBlur={() => setFocusedField((f) => (f === "name" ? null : f))}
                            placeholder="HDFC Millennia"
                            placeholderTextColor={darkGoldTheme.textMuted}
                            selectionColor={darkGoldTheme.goldBright}
                            returnKeyType="next"
                            onSubmitEditing={() => issuerRef.current?.focus()}
                          />
                        </Pressable>

                        {/* Row 3: Issuer / Bank */}
                        <Pressable
                          onPress={() => issuerRef.current?.focus()}
                          style={[
                            styles.inlineRow,
                            focusedField === "issuer" && styles.inlineRowFocused,
                          ]}
                        >
                          <Text style={styles.inlineLabel}>Issuer / Bank</Text>
                          <TextInput
                            ref={issuerRef}
                            style={styles.inlineInput}
                            value={issuer}
                            onChangeText={setIssuer}
                            onFocus={() => {
                              setTypeMenuOpen(false);
                              setModeMenuOpen(false);
                              setFocusedField("issuer");
                            }}
                            onBlur={() => setFocusedField((f) => (f === "issuer" ? null : f))}
                            placeholder="HDFC Bank"
                            placeholderTextColor={darkGoldTheme.textMuted}
                            selectionColor={darkGoldTheme.goldBright}
                            returnKeyType="next"
                            onSubmitEditing={() => maskRef.current?.focus()}
                          />
                        </Pressable>

                        {/* Row 4: Last 4 Digits */}
                        <Pressable
                          onPress={() => maskRef.current?.focus()}
                          style={[
                            styles.inlineRow,
                            styles.inlineRowLast,
                            focusedField === "mask" && styles.inlineRowFocused,
                          ]}
                        >
                          <Text style={styles.inlineLabel}>Last 4 Digits</Text>
                          <TextInput
                            ref={maskRef}
                            style={[styles.inlineInput, styles.inlineMonoInput]}
                            value={mask}
                            onChangeText={(txt) => setMask(txt.replace(/\D/g, "").slice(0, 4))}
                            onFocus={() => {
                              setTypeMenuOpen(false);
                              setModeMenuOpen(false);
                              setFocusedField("mask");
                            }}
                            onBlur={() => setFocusedField((f) => (f === "mask" ? null : f))}
                            keyboardType="number-pad"
                            maxLength={4}
                            placeholder="1234"
                            placeholderTextColor={darkGoldTheme.textMuted}
                            selectionColor={darkGoldTheme.goldBright}
                            returnKeyType="done"
                          />
                        </Pressable>

                        <AuthError message={modalError} />

                        {!editingCard ? (
                          <Pressable
                            onPress={() => void handleSaveManual()}
                            disabled={modalBusy}
                            style={styles.quickActionLink}
                          >
                            <Text style={styles.quickActionLinkText}>
                              Skip limits & save now
                            </Text>
                          </Pressable>
                        ) : null}
                      </View>
                    ) : (
                      <View style={styles.inlineRows}>
                        {/* Currency inline toggle */}
                        <View style={styles.inlineRow}>
                          <Text style={styles.inlineLabel}>Currency</Text>
                          <View style={styles.inlineCurrencyGroup}>
                            {(["INR", "USD"] as const).map((code) => {
                              const active = currency === code;
                              return (
                                <Pressable
                                  key={code}
                                  onPress={() => setCurrency(code)}
                                  style={[
                                    styles.inlineCurrencyChip,
                                    active && styles.inlineCurrencyChipActive,
                                  ]}
                                >
                                  <Text
                                    style={[
                                      styles.inlineCurrencyText,
                                      active && styles.inlineCurrencyTextActive,
                                    ]}
                                  >
                                    {code === "INR" ? "₹ INR" : "$ USD"}
                                  </Text>
                                </Pressable>
                              );
                            })}
                          </View>
                        </View>

                        {/* Current Balance */}
                        <Pressable
                          onPress={() => balanceRef.current?.focus()}
                          style={[
                            styles.inlineRow,
                            focusedField === "balance" && styles.inlineRowFocused,
                          ]}
                        >
                          <Text style={styles.inlineLabel}>Current Balance</Text>
                          <TextInput
                            ref={balanceRef}
                            style={styles.inlineInput}
                            value={currentBalance}
                            onChangeText={setCurrentBalance}
                            onFocus={() => setFocusedField("balance")}
                            onBlur={() => setFocusedField((f) => (f === "balance" ? null : f))}
                            keyboardType="numeric"
                            placeholder="0"
                            placeholderTextColor={darkGoldTheme.textMuted}
                            selectionColor={darkGoldTheme.goldBright}
                          />
                        </Pressable>

                        {/* Credit Limit */}
                        <Pressable
                          onPress={() => limitRef.current?.focus()}
                          style={[
                            styles.inlineRow,
                            focusedField === "limit" && styles.inlineRowFocused,
                          ]}
                        >
                          <Text style={styles.inlineLabel}>Credit Limit</Text>
                          <TextInput
                            ref={limitRef}
                            style={styles.inlineInput}
                            value={creditLimit}
                            onChangeText={setCreditLimit}
                            onFocus={() => setFocusedField("limit")}
                            onBlur={() => setFocusedField((f) => (f === "limit" ? null : f))}
                            keyboardType="numeric"
                            placeholder="100000"
                            placeholderTextColor={darkGoldTheme.textMuted}
                            selectionColor={darkGoldTheme.goldBright}
                          />
                        </Pressable>

                        {/* Due Day with (?) hint */}
                        <Pressable
                          onPress={() => dueDayRef.current?.focus()}
                          style={[
                            styles.inlineRow,
                            focusedField === "dueDay" && styles.inlineRowFocused,
                          ]}
                        >
                          <View style={styles.labelWithHint}>
                            <Text style={styles.inlineLabel}>Due Day</Text>
                            <Pressable
                              onPress={() => setShowDueHint((prev) => !prev)}
                              hitSlop={8}
                              style={styles.hintCircle}
                              accessibilityLabel="Due day info"
                            >
                              <Text style={styles.hintCircleText}>?</Text>
                            </Pressable>
                          </View>
                          <TextInput
                            ref={dueDayRef}
                            style={styles.inlineInput}
                            value={dueDayOfMonth}
                            onChangeText={(txt) => setDueDayOfMonth(txt.replace(/\D/g, "").slice(0, 2))}
                            onFocus={() => setFocusedField("dueDay")}
                            onBlur={() => setFocusedField((f) => (f === "dueDay" ? null : f))}
                            keyboardType="number-pad"
                            maxLength={2}
                            placeholder="15"
                            placeholderTextColor={darkGoldTheme.textMuted}
                            selectionColor={darkGoldTheme.goldBright}
                          />
                        </Pressable>

                        {showDueHint ? (
                          <View style={styles.hintBanner}>
                            <Text style={styles.hintBannerText}>
                              Statement due day of month (1–31) for payment reminders.
                            </Text>
                          </View>
                        ) : null}

                        {/* APR % */}
                        <Pressable
                          onPress={() => aprRef.current?.focus()}
                          style={[
                            styles.inlineRow,
                            styles.inlineRowLast,
                            focusedField === "apr" && styles.inlineRowFocused,
                          ]}
                        >
                          <Text style={styles.inlineLabel}>APR % (Optional)</Text>
                          <TextInput
                            ref={aprRef}
                            style={styles.inlineInput}
                            value={apr}
                            onChangeText={setApr}
                            onFocus={() => setFocusedField("apr")}
                            onBlur={() => setFocusedField((f) => (f === "apr" ? null : f))}
                            keyboardType="numeric"
                            placeholder="36"
                            placeholderTextColor={darkGoldTheme.textMuted}
                            selectionColor={darkGoldTheme.goldBright}
                          />
                        </Pressable>

                        <AuthError message={modalError} />

                        <Pressable
                          onPress={() => {
                            setManualStep("identity");
                            setModalError("");
                          }}
                          style={styles.quickActionLink}
                        >
                          <Text style={styles.quickActionLinkText}>← Back to Card Details</Text>
                        </Pressable>
                      </View>
                    )}
                  </View>

                  {/* Circular Floating CTA Button with layered gold halo */}
                  <View style={styles.floatingCtaWrap}>
                    <View pointerEvents="none" style={styles.ctaHaloOuter} />
                    <View pointerEvents="none" style={styles.ctaHaloInner} />
                    <Pressable
                      onPress={() => {
                        if (mode === "plaid" && !editingCard) {
                          void handlePlaidLink();
                        } else if (manualStep === "identity") {
                          handleNextStep();
                        } else {
                          void handleSaveManual();
                        }
                      }}
                      disabled={
                        modalBusy || (mode === "plaid" && !editingCard && !plaidConfigured)
                      }
                      accessibilityRole="button"
                      accessibilityLabel={
                        mode === "plaid" && !editingCard
                          ? "Connect with Plaid"
                          : manualStep === "identity"
                            ? "Continue to Limits and Due Date"
                            : editingCard
                              ? "Save Card Changes"
                              : "Add Credit Card"
                      }
                      style={({ pressed }) => [
                        styles.ctaCircleBtn,
                        pressed && { transform: [{ scale: 0.95 }] },
                        (modalBusy ||
                          (mode === "plaid" && !editingCard && !plaidConfigured)) &&
                          styles.ctaCircleBtnDisabled,
                      ]}
                    >
                      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                        <Svg width="100%" height="100%" viewBox="0 0 60 60">
                          <Defs>
                            <LinearGradient id="ctaCircleGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                              <Stop offset="0%" stopColor="#F5D377" />
                              <Stop offset="50%" stopColor="#DBA535" />
                              <Stop offset="100%" stopColor="#AE7613" />
                            </LinearGradient>
                          </Defs>
                          <Circle cx="30" cy="30" r="30" fill="url(#ctaCircleGrad)" />
                        </Svg>
                      </View>

                      {modalBusy ? (
                        <ActivityIndicator color={darkGoldTheme.textOnGold} />
                      ) : mode === "manual" && manualStep === "identity" ? (
                        <Svg width={24} height={24} viewBox="0 0 24 24" fill="none">
                          <Path
                            d="M5 12h14m0 0-5.5-5.5M19 12l-5.5 5.5"
                            stroke={darkGoldTheme.textOnGold}
                            strokeWidth={2.4}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </Svg>
                      ) : editingCard ? (
                        <Svg width={24} height={24} viewBox="0 0 24 24" fill="none">
                          <Path
                            d="M5 12.5l4.5 4.5L19 7.5"
                            stroke={darkGoldTheme.textOnGold}
                            strokeWidth={2.5}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </Svg>
                      ) : (
                        <Svg width={24} height={24} viewBox="0 0 24 24" fill="none">
                          <Path
                            d="M12 5v14M5 12h14"
                            stroke={darkGoldTheme.textOnGold}
                            strokeWidth={2.4}
                            strokeLinecap="round"
                          />
                        </Svg>
                      )}
                    </Pressable>
                  </View>
                </View>
              </ScrollView>
            </KeyboardAvoidingView>
          </SafeAreaView>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  sectionWrap: {
    marginTop: spacing.lg,
  },
  sectionTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
    gap: 10,
  },
  sectionTitle: {
    color: darkGoldTheme.textPrimary,
    fontSize: 19,
    fontWeight: "800",
    letterSpacing: -0.3,
  },
  addPill: {
    backgroundColor: "rgba(236, 194, 90, 0.14)",
    borderWidth: 1,
    borderColor: darkGoldTheme.cardBorderStrong,
    borderRadius: radii.pill,
    paddingHorizontal: 13,
    paddingVertical: 7,
  },
  addPillText: {
    color: darkGoldTheme.goldBright,
    fontSize: 12,
    fontWeight: "800",
  },
  summaryStrip: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: darkGoldTheme.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: darkGoldTheme.cardBorder,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 10,
    gap: 12,
  },
  summaryCell: {
    flex: 1,
  },
  summaryLabel: {
    color: darkGoldTheme.textMuted,
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 0.9,
  },
  summaryValue: {
    color: darkGoldTheme.textPrimary,
    fontSize: 15,
    fontWeight: "800",
    marginTop: 2,
  },
  summaryDivider: {
    width: 1,
    height: 26,
    backgroundColor: "rgba(218, 168, 66, 0.18)",
  },
  utilBadge: {
    backgroundColor: "rgba(236, 194, 90, 0.14)",
    borderWidth: 1,
    borderColor: "rgba(236, 194, 90, 0.34)",
    borderRadius: radii.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  utilBadgeDanger: {
    backgroundColor: darkGoldTheme.dangerBg,
    borderColor: darkGoldTheme.dangerBorder,
  },
  utilBadgeText: {
    color: darkGoldTheme.goldBright,
    fontSize: 11,
    fontWeight: "800",
  },
  utilBadgeTextDanger: {
    color: darkGoldTheme.danger,
  },
  emptyCard: {
    backgroundColor: "rgba(20, 16, 10, 0.88)",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: darkGoldTheme.cardBorder,
    padding: 16,
  },
  emptyTitle: {
    color: darkGoldTheme.textPrimary,
    fontSize: 15,
    fontWeight: "700",
  },
  emptySub: {
    color: darkGoldTheme.textMuted,
    fontSize: 12,
    marginTop: 4,
    lineHeight: 18,
  },
  emptyActions: {
    flexDirection: "row",
    gap: 8,
    marginTop: 12,
  },
  secondaryBtn: {
    flex: 1,
    alignItems: "center",
    backgroundColor: darkGoldTheme.goldBright,
    borderRadius: radii.pill,
    paddingVertical: 9,
  },
  secondaryBtnText: {
    color: darkGoldTheme.textOnGold,
    fontSize: 12,
    fontWeight: "800",
  },
  goldGhostBtn: {
    flex: 1,
    alignItems: "center",
    backgroundColor: "rgba(255, 248, 228, 0.06)",
    borderWidth: 1,
    borderColor: darkGoldTheme.cardBorder,
    borderRadius: radii.pill,
    paddingVertical: 9,
  },
  goldGhostBtnText: {
    color: darkGoldTheme.textPrimary,
    fontSize: 12,
    fontWeight: "700",
  },
  cardList: {
    gap: 10,
  },
  cardItem: {
    backgroundColor: darkGoldTheme.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: darkGoldTheme.cardBorder,
    padding: 14,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 10,
  },
  cardTitleWrap: {
    flex: 1,
  },
  cardName: {
    color: darkGoldTheme.textPrimary,
    fontSize: 15,
    fontWeight: "800",
  },
  cardMeta: {
    color: darkGoldTheme.textMuted,
    fontSize: 12,
    marginTop: 2,
  },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  sourceBadge: {
    borderRadius: radii.pill,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderWidth: 1,
  },
  plaidBadge: {
    backgroundColor: "rgba(236, 194, 90, 0.14)",
    borderColor: "rgba(236, 194, 90, 0.36)",
  },
  manualBadge: {
    backgroundColor: "rgba(255, 248, 228, 0.06)",
    borderColor: "rgba(218, 168, 66, 0.22)",
  },
  sourceBadgeText: {
    fontSize: 11,
    fontWeight: "700",
  },
  plaidBadgeText: {
    color: darkGoldTheme.goldBright,
  },
  manualBadgeText: {
    color: darkGoldTheme.textSecondary,
  },
  balanceRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
    marginTop: 12,
  },
  balanceLabel: {
    color: darkGoldTheme.textMuted,
    fontSize: 11,
    fontWeight: "600",
  },
  balanceAmount: {
    color: darkGoldTheme.textPrimary,
    fontSize: 19,
    fontWeight: "800",
    marginTop: 2,
  },
  limitCol: {
    alignItems: "flex-end",
  },
  limitAmount: {
    color: darkGoldTheme.textSecondary,
    fontSize: 14,
    fontWeight: "700",
    marginTop: 2,
  },
  progressWrap: {
    marginTop: 10,
  },
  progressTrack: {
    height: 6,
    borderRadius: 99,
    backgroundColor: "rgba(255, 248, 228, 0.08)",
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    borderRadius: 99,
    backgroundColor: darkGoldTheme.goldBright,
  },
  progressFillDanger: {
    backgroundColor: darkGoldTheme.danger,
  },
  utilText: {
    color: darkGoldTheme.textSecondary,
    fontSize: 11,
    fontWeight: "600",
    marginTop: 5,
  },
  utilTextDanger: {
    color: darkGoldTheme.danger,
  },
  cardFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 12,
    gap: 8,
  },
  footerInfoRow: {
    flex: 1,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  footerPill: {
    color: darkGoldTheme.textSecondary,
    fontSize: 11,
    fontWeight: "600",
    backgroundColor: "rgba(255, 248, 228, 0.05)",
    borderRadius: radii.pill,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  actionPill: {
    backgroundColor: "rgba(236, 194, 90, 0.14)",
    borderWidth: 1,
    borderColor: "rgba(236, 194, 90, 0.34)",
    borderRadius: radii.pill,
    paddingHorizontal: 13,
    paddingVertical: 6,
    minWidth: 56,
    alignItems: "center",
  },
  actionPillText: {
    color: darkGoldTheme.goldBright,
    fontSize: 12,
    fontWeight: "700",
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(5, 4, 2, 0.90)",
  },
  modalSafe: {
    flex: 1,
  },
  modalFlex: {
    flex: 1,
  },
  modalScrollContent: {
    flexGrow: 1,
    justifyContent: "center",
    paddingHorizontal: 18,
    paddingVertical: 20,
  },
  modalStage: {
    width: "100%",
    maxWidth: 400,
    alignSelf: "center",
  },
  stageTopBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 14,
    paddingHorizontal: 4,
  },
  stageEyebrow: {
    color: darkGoldTheme.goldBright,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1.4,
  },
  stageClosePill: {
    backgroundColor: "rgba(255, 248, 228, 0.06)",
    borderWidth: 1,
    borderColor: darkGoldTheme.cardBorder,
    borderRadius: radii.pill,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  stageCloseText: {
    color: darkGoldTheme.textSecondary,
    fontSize: 12,
    fontWeight: "700",
  },
  cardStackWrap: {
    zIndex: 5,
    paddingHorizontal: 6,
  },
  stackedCardFar: {
    height: 10,
    marginHorizontal: 32,
    borderTopLeftRadius: 14,
    borderTopRightRadius: 14,
    backgroundColor: "rgba(218, 168, 66, 0.10)",
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: "rgba(218, 168, 66, 0.20)",
  },
  stackedCardNear: {
    height: 10,
    marginHorizontal: 18,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    backgroundColor: "rgba(42, 31, 13, 0.92)",
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: "rgba(232, 188, 86, 0.28)",
  },
  previewCard: {
    height: 182,
    borderRadius: 18,
    overflow: "hidden",
    paddingHorizontal: 20,
    paddingVertical: 18,
    justifyContent: "space-between",
    borderWidth: 1,
    borderColor: "rgba(252, 229, 156, 0.36)",
    backgroundColor: "#2C1E09",
    shadowColor: darkGoldTheme.gold,
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.38,
    shadowRadius: 24,
    elevation: 14,
  },
  previewCardTopEdge: {
    position: "absolute",
    top: 0,
    left: 16,
    right: 16,
    height: 1,
    backgroundColor: "rgba(255, 245, 212, 0.38)",
  },
  previewTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  networkWordBadge: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 7,
    backgroundColor: "rgba(250, 246, 237, 0.14)",
    borderWidth: 1,
    borderColor: "rgba(250, 246, 237, 0.26)",
  },
  networkVisaText: {
    color: "#FAF6ED",
    fontSize: 13,
    fontWeight: "900",
    fontStyle: "italic",
    letterSpacing: 1.1,
  },
  networkRupayText: {
    color: "#FAF6ED",
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 0.4,
  },
  previewTag: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.pill,
    backgroundColor: "rgba(9, 8, 6, 0.34)",
    borderWidth: 1,
    borderColor: "rgba(250, 246, 237, 0.22)",
  },
  previewTagText: {
    color: "#FAF6ED",
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.8,
  },
  previewNumber: {
    color: "#FAF6ED",
    fontSize: 17,
    fontWeight: "700",
    letterSpacing: 1.6,
    fontVariant: ["tabular-nums"],
  },
  previewBottomRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    gap: 10,
  },
  previewMetaColWide: {
    flex: 1.35,
  },
  previewMetaCol: {
    flex: 0.9,
  },
  previewMetaLabel: {
    color: "rgba(250, 246, 237, 0.68)",
    fontSize: 10,
    fontWeight: "600",
    marginBottom: 2,
  },
  previewMetaValue: {
    color: "#FAF6ED",
    fontSize: 13,
    fontWeight: "800",
  },
  detailsPanel: {
    zIndex: 2,
    backgroundColor: darkGoldTheme.bgElevated,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: darkGoldTheme.cardBorderStrong,
    marginTop: -56,
    paddingTop: 74,
    paddingHorizontal: 20,
    paddingBottom: 42,
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 18 },
    shadowOpacity: 0.55,
    shadowRadius: 28,
    elevation: 10,
  },
  detailsHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 14,
  },
  detailsTitleBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  detailsTitle: {
    color: darkGoldTheme.textPrimary,
    fontSize: 18,
    fontWeight: "800",
    letterSpacing: -0.2,
  },
  stepBarsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  stepBarTouch: {
    paddingVertical: 6,
  },
  stepBar: {
    width: 14,
    height: 2.5,
    borderRadius: 99,
    backgroundColor: "rgba(218, 168, 66, 0.28)",
  },
  stepBarActive: {
    width: 26,
    height: 3.5,
    backgroundColor: darkGoldTheme.goldBright,
  },
  modePopover: {
    position: "absolute",
    top: 108,
    left: 20,
    width: 210,
    zIndex: 30,
    elevation: 20,
    backgroundColor: "#1B160D",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: darkGoldTheme.cardBorderStrong,
    padding: 6,
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.65,
    shadowRadius: 20,
  },
  popoverOption: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
  },
  popoverOptionActive: {
    backgroundColor: "rgba(236, 194, 90, 0.16)",
  },
  popoverOptionText: {
    color: darkGoldTheme.textPrimary,
    fontSize: 13,
    fontWeight: "700",
  },
  popoverOptionTextActive: {
    color: darkGoldTheme.goldBright,
  },
  popoverOptionSub: {
    color: darkGoldTheme.textMuted,
    fontSize: 11,
    marginTop: 1,
  },
  typePopover: {
    position: "absolute",
    top: 114,
    right: 20,
    width: 152,
    zIndex: 30,
    elevation: 20,
    backgroundColor: "#1B160D",
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: darkGoldTheme.cardBorderStrong,
    padding: 6,
    shadowColor: darkGoldTheme.gold,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.28,
    shadowRadius: 18,
  },
  typePopoverItem: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
  },
  typePopoverItemActive: {
    backgroundColor: "rgba(236, 194, 90, 0.20)",
  },
  typePopoverText: {
    color: darkGoldTheme.textSecondary,
    fontSize: 13,
    fontWeight: "600",
  },
  typePopoverTextActive: {
    color: darkGoldTheme.goldBright,
    fontWeight: "800",
  },
  typeActiveDot: {
    width: 6,
    height: 6,
    borderRadius: 99,
    backgroundColor: darkGoldTheme.goldBright,
  },
  plaidBody: {
    gap: 12,
    paddingTop: 4,
  },
  plaidDesc: {
    color: darkGoldTheme.textSecondary,
    fontSize: 13,
    lineHeight: 19,
  },
  sandboxHintBox: {
    backgroundColor: "rgba(236, 194, 90, 0.10)",
    borderWidth: 1,
    borderColor: "rgba(236, 194, 90, 0.28)",
    borderRadius: 14,
    padding: 12,
  },
  sandboxHintTitle: {
    color: darkGoldTheme.goldBright,
    fontSize: 12,
    fontWeight: "800",
    marginBottom: 4,
  },
  sandboxHintText: {
    color: darkGoldTheme.textSecondary,
    fontSize: 12,
    lineHeight: 18,
  },
  warnBox: {
    backgroundColor: darkGoldTheme.dangerBg,
    borderWidth: 1,
    borderColor: darkGoldTheme.dangerBorder,
    borderRadius: 14,
    padding: 12,
  },
  warnText: {
    color: darkGoldTheme.danger,
    fontSize: 12,
    lineHeight: 18,
  },
  inlineRows: {
    gap: 4,
  },
  inlineRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 48,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(218, 168, 66, 0.16)",
    borderRadius: 12,
    gap: 12,
  },
  inlineRowLast: {
    borderBottomWidth: 0,
  },
  inlineRowFocused: {
    backgroundColor: "rgba(236, 194, 90, 0.12)",
    borderBottomColor: "rgba(236, 194, 90, 0.42)",
  },
  inlineLabel: {
    color: darkGoldTheme.textSecondary,
    fontSize: 13,
    fontWeight: "600",
  },
  inlineDropdownVal: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  inlineValueText: {
    color: darkGoldTheme.textPrimary,
    fontSize: 14,
    fontWeight: "800",
  },
  inlineInput: {
    flex: 1,
    textAlign: "right",
    color: darkGoldTheme.textPrimary,
    fontSize: 14,
    fontWeight: "700",
    paddingVertical: 10,
  },
  inlineMonoInput: {
    fontVariant: ["tabular-nums"],
    letterSpacing: 1.5,
  },
  inlineCurrencyGroup: {
    flexDirection: "row",
    gap: 6,
  },
  inlineCurrencyChip: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: radii.pill,
    backgroundColor: darkGoldTheme.inputBg,
    borderWidth: 1,
    borderColor: darkGoldTheme.inputBorder,
  },
  inlineCurrencyChipActive: {
    backgroundColor: darkGoldTheme.goldBright,
    borderColor: "#FBE6A2",
  },
  inlineCurrencyText: {
    color: darkGoldTheme.textSecondary,
    fontSize: 12,
    fontWeight: "700",
  },
  inlineCurrencyTextActive: {
    color: darkGoldTheme.textOnGold,
    fontWeight: "800",
  },
  labelWithHint: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  hintCircle: {
    width: 17,
    height: 17,
    borderRadius: 99,
    borderWidth: 1,
    borderColor: "rgba(218, 168, 66, 0.45)",
    alignItems: "center",
    justifyContent: "center",
  },
  hintCircleText: {
    color: darkGoldTheme.goldBright,
    fontSize: 10,
    fontWeight: "800",
  },
  hintBanner: {
    backgroundColor: "rgba(236, 194, 90, 0.08)",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginVertical: 4,
  },
  hintBannerText: {
    color: darkGoldTheme.textSecondary,
    fontSize: 11,
    lineHeight: 16,
  },
  quickActionLink: {
    alignSelf: "center",
    paddingVertical: 6,
    marginTop: 4,
  },
  quickActionLinkText: {
    color: darkGoldTheme.goldBright,
    fontSize: 12,
    fontWeight: "700",
  },
  floatingCtaWrap: {
    zIndex: 15,
    alignSelf: "center",
    alignItems: "center",
    justifyContent: "center",
    marginTop: -29,
    width: 84,
    height: 64,
  },
  ctaHaloOuter: {
    position: "absolute",
    width: 58,
    height: 58,
    borderRadius: 99,
    backgroundColor: "rgba(217, 164, 52, 0.14)",
    transform: [{ translateX: 14 }],
  },
  ctaHaloInner: {
    position: "absolute",
    width: 58,
    height: 58,
    borderRadius: 99,
    backgroundColor: "rgba(217, 164, 52, 0.24)",
    transform: [{ translateX: 7 }],
  },
  ctaCircleBtn: {
    width: 58,
    height: 58,
    borderRadius: 99,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(255, 236, 179, 0.65)",
    shadowColor: darkGoldTheme.gold,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.45,
    shadowRadius: 16,
    elevation: 12,
  },
  ctaCircleBtnDisabled: {
    opacity: 0.45,
  },
});
