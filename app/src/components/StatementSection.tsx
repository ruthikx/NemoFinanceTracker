import { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { apiRequest } from "../api/client";
import {
  pickPdfAsset,
  pollStatementUntilDone,
  statementErrorMessage,
  uploadPdfStatement,
  type ExtractedStatementRow,
  type StatementRecord,
} from "../api/statements";
import { GoldButton } from "./AuthUI";
import { TabIcon } from "./GoldIcons";
import { darkGoldTheme, radii, spacing } from "../theme/theme";

const REVIEW_CATEGORIES = [
  "housing",
  "food",
  "transport",
  "utilities",
  "health",
  "shopping",
  "entertainment",
  "education",
  "income",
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

type StatementSectionProps = {
  token: string | null;
  statements: StatementRecord[];
  busy: boolean;
  onBusyChange: (busy: boolean) => void;
  onError: (message: string) => void;
  onNotice: (message: string) => void;
  onReload: () => Promise<void>;
};

export function StatementSection({
  token,
  statements,
  busy,
  onBusyChange,
  onError,
  onNotice,
  onReload,
}: StatementSectionProps) {
  const [uploading, setUploading] = useState(false);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [editingRow, setEditingRow] = useState<{
    statementId: string;
    index: number;
    description: string;
    amount: string;
    type: "income" | "expense";
    category: string;
  } | null>(null);

  const visibleStatements = statements.filter((s) => s.status !== "confirmed");

  async function handleUploadNew(replaceFailedId?: string) {
    if (!token || uploading || busy) return;
    onError("");
    onNotice("");
    try {
      const asset = await pickPdfAsset();
      if (!asset) return;
      setUploading(true);
      if (replaceFailedId) {
        await apiRequest(`/statements/${replaceFailedId}`, { method: "DELETE", token }).catch(() => null);
      }
      const { statementId } = await uploadPdfStatement(asset, token);
      const result = await pollStatementUntilDone(statementId, token);
      await onReload();
      if (result.status === "failed") {
        onError(statementErrorMessage(result.errorCode));
      } else if (result.status === "review") {
        onNotice(`Extracted ${result.extracted.length} transactions from ${asset.name}.`);
      } else {
        onNotice("Statement uploaded and still processing. Pull down to refresh in a moment.");
      }
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : "Could not upload statement");
    } finally {
      setUploading(false);
    }
  }

  async function dismissStatement(statement: StatementRecord) {
    if (!token) return;
    onBusyChange(true);
    onError("");
    try {
      await apiRequest(`/statements/${statement._id}`, { method: "DELETE", token });
      if (editingRow?.statementId === statement._id) setEditingRow(null);
      await onReload();
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : "Could not delete statement");
    } finally {
      onBusyChange(false);
    }
  }

  function confirmDeleteStatement(statement: StatementRecord) {
    Alert.alert("Delete statement", `Remove "${statement.fileName}"?`, [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => void dismissStatement(statement) },
    ]);
  }

  async function saveUpdatedRows(statementId: string, updated: ExtractedStatementRow[]) {
    if (!token) return;
    onBusyChange(true);
    onError("");
    try {
      await apiRequest(`/statements/${statementId}/rows`, {
        method: "PATCH",
        token,
        body: { extracted: updated },
      });
      setEditingRow(null);
      await onReload();
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : "Could not update statement rows");
    } finally {
      onBusyChange(false);
    }
  }

  async function removeRow(statement: StatementRecord, index: number) {
    const nextRows = statement.extracted.filter((_, idx) => idx !== index);
    await saveUpdatedRows(statement._id, nextRows);
  }

  async function saveRowEdit(statement: StatementRecord) {
    if (!editingRow || editingRow.statementId !== statement._id) return;
    const parsedAmount = Number(editingRow.amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      onError("Enter a valid positive amount for the row.");
      return;
    }
    const nextRows = statement.extracted.map((row, idx) =>
      idx === editingRow.index
        ? {
            ...row,
            description: editingRow.description.trim() || "Bank transaction",
            amount: parsedAmount,
            type: editingRow.type,
            category: editingRow.type === "income" ? "income" : editingRow.category,
          }
        : row,
    );
    await saveUpdatedRows(statement._id, nextRows);
  }

  async function confirmStatement(statement: StatementRecord) {
    if (!token) return;
    onBusyChange(true);
    onError("");
    onNotice("");
    try {
      const res = await apiRequest<{ ok: boolean; createdCount?: number; skippedCount?: number }>(
        `/statements/${statement._id}/confirm`,
        { method: "POST", token },
      );
      await onReload();
      const created = res.createdCount ?? statement.extracted.length;
      const skipped = res.skippedCount ?? 0;
      onNotice(
        skipped > 0
          ? `Imported ${created} transactions (${skipped} duplicates skipped).`
          : `Imported ${created} transactions from ${statement.fileName}.`,
      );
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : "Could not confirm statement");
    } finally {
      onBusyChange(false);
    }
  }

  return (
    <View style={styles.sectionWrap}>
      <View style={styles.sectionTop}>
        <Text style={styles.sectionTitle}>Bank Statements</Text>
        <Pressable
          onPress={() => void handleUploadNew()}
          disabled={uploading || busy}
          style={({ pressed }) => [styles.uploadPill, pressed && { opacity: 0.8 }]}
          accessibilityRole="button"
          accessibilityLabel="Upload PDF Statement"
        >
          {uploading ? (
            <ActivityIndicator size="small" color={darkGoldTheme.goldBright} />
          ) : (
            <Text style={styles.uploadPillText}>+ Upload PDF Statement</Text>
          )}
        </Pressable>
      </View>

      {visibleStatements.map((statement) => {
        if (statement.status === "processing" || statement.status === "uploaded") {
          return (
            <View key={statement._id} style={styles.statementCard}>
              <View style={styles.statementHeader}>
                <Text style={styles.statementTitle} numberOfLines={1}>
                  {statement.fileName}
                </Text>
                <View style={styles.processingBadge}>
                  <ActivityIndicator size="small" color={darkGoldTheme.goldBright} />
                  <Text style={styles.reviewBadgeText}>Processing</Text>
                </View>
              </View>
              <Text style={styles.statusSubText}>
                Reading and categorising transactions from your PDF...
              </Text>
              <View style={styles.actionRow}>
                <Pressable onPress={() => void onReload()} style={styles.secondaryBtn}>
                  <Text style={styles.secondaryBtnText}>Refresh</Text>
                </Pressable>
                <Pressable
                  onPress={() => confirmDeleteStatement(statement)}
                  style={styles.ghostDangerBtn}
                >
                  <Text style={styles.ghostDangerText}>Cancel</Text>
                </Pressable>
              </View>
            </View>
          );
        }

        if (statement.status === "failed") {
          return (
            <View key={statement._id} style={[styles.statementCard, styles.failedCard]}>
              <View style={styles.statementHeader}>
                <Text style={styles.statementTitle} numberOfLines={1}>
                  {statement.fileName}
                </Text>
                <View style={styles.failedBadge}>
                  <Text style={styles.failedBadgeText}>Failed</Text>
                </View>
              </View>
              <Text style={styles.failedReason}>{statementErrorMessage(statement.errorCode)}</Text>
              <View style={styles.actionRow}>
                <Pressable
                  onPress={() => void handleUploadNew(statement._id)}
                  disabled={uploading || busy}
                  style={styles.secondaryBtn}
                >
                  <Text style={styles.secondaryBtnText}>Retry Upload</Text>
                </Pressable>
                <Pressable
                  onPress={() => void dismissStatement(statement)}
                  disabled={busy}
                  style={styles.ghostDangerBtn}
                >
                  <Text style={styles.ghostDangerText}>Dismiss</Text>
                </Pressable>
              </View>
            </View>
          );
        }

        const isExpanded = !!expandedIds[statement._id];
        const rowsToShow = isExpanded ? statement.extracted : statement.extracted.slice(0, 3);

        return (
          <View key={statement._id} style={styles.statementCard}>
            <View style={styles.statementHeader}>
              <Text style={styles.statementTitle} numberOfLines={1}>
                {statement.fileName}
              </Text>
              <View style={styles.reviewBadge}>
                <Text style={styles.reviewBadgeText}>
                  {statement.extracted.length} to review
                </Text>
              </View>
              <Pressable
                onPress={() => confirmDeleteStatement(statement)}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={`Delete ${statement.fileName}`}
              >
                <TabIcon name="trash" color={darkGoldTheme.textMuted} size={15} />
              </Pressable>
            </View>

            {rowsToShow.map((row, index) => {
              const isEditingThis =
                editingRow?.statementId === statement._id && editingRow.index === index;

              if (isEditingThis && editingRow) {
                return (
                  <View key={`${statement._id}-edit-${index}`} style={styles.editRowCard}>
                    <TextInput
                      style={styles.editInput}
                      value={editingRow.description}
                      onChangeText={(text) =>
                        setEditingRow((prev) => (prev ? { ...prev, description: text } : null))
                      }
                      placeholder="Description"
                      placeholderTextColor={darkGoldTheme.textMuted}
                    />
                    <View style={styles.editSplit}>
                      <TextInput
                        style={[styles.editInput, styles.editAmountInput]}
                        value={editingRow.amount}
                        onChangeText={(text) =>
                          setEditingRow((prev) => (prev ? { ...prev, amount: text } : null))
                        }
                        keyboardType="numeric"
                        placeholder="Amount"
                        placeholderTextColor={darkGoldTheme.textMuted}
                      />
                      {(["expense", "income"] as const).map((t) => {
                        const active = editingRow.type === t;
                        return (
                          <Pressable
                            key={t}
                            onPress={() =>
                              setEditingRow((prev) => (prev ? { ...prev, type: t } : null))
                            }
                            style={[styles.miniPill, active && styles.miniPillActive]}
                          >
                            <Text
                              style={[styles.miniPillText, active && styles.miniPillTextActive]}
                            >
                              {capitalize(t)}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                    {editingRow.type === "expense" ? (
                      <View style={styles.catChipWrap}>
                        {REVIEW_CATEGORIES.filter((c) => c !== "income").map((cat) => {
                          const active = editingRow.category === cat;
                          return (
                            <Pressable
                              key={cat}
                              onPress={() =>
                                setEditingRow((prev) => (prev ? { ...prev, category: cat } : null))
                              }
                              style={[styles.miniPill, active && styles.miniPillActive]}
                            >
                              <Text
                                style={[styles.miniPillText, active && styles.miniPillTextActive]}
                              >
                                {capitalize(cat)}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    ) : null}
                    <View style={styles.actionRow}>
                      <Pressable
                        onPress={() => void saveRowEdit(statement)}
                        disabled={busy}
                        style={styles.secondaryBtn}
                      >
                        <Text style={styles.secondaryBtnText}>Save Row</Text>
                      </Pressable>
                      <Pressable
                        onPress={() => setEditingRow(null)}
                        style={styles.ghostDangerBtn}
                      >
                        <Text style={styles.ghostDangerText}>Cancel</Text>
                      </Pressable>
                    </View>
                  </View>
                );
              }

              return (
                <View key={`${statement._id}-${index}`} style={styles.statementRow}>
                  <Pressable
                    style={styles.statementRowLeft}
                    onPress={() =>
                      setEditingRow({
                        statementId: statement._id,
                        index,
                        description: row.description,
                        amount: String(row.amount),
                        type: row.type,
                        category: row.category,
                      })
                    }
                  >
                    <Text style={styles.statementRowDesc} numberOfLines={1}>
                      {row.description}
                    </Text>
                    <Text style={styles.statementRowMeta}>
                      {capitalize(row.category)} •{" "}
                      {new Date(row.date).toLocaleDateString("en-IN", {
                        day: "numeric",
                        month: "short",
                      })}{" "}
                      • Tap to edit
                    </Text>
                  </Pressable>
                  <Text
                    style={[
                      styles.statementRowAmount,
                      row.type === "expense" ? styles.txExpense : styles.txIncome,
                    ]}
                  >
                    {row.type === "expense" ? "-" : "+"}
                    {formatINR(row.amount)}
                  </Text>
                  <Pressable
                    onPress={() => void removeRow(statement, index)}
                    disabled={busy}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove row ${row.description}`}
                  >
                    <TabIcon name="trash" color={darkGoldTheme.textMuted} size={14} />
                  </Pressable>
                </View>
              );
            })}

            {statement.extracted.length > 3 ? (
              <Pressable
                onPress={() =>
                  setExpandedIds((prev) => ({ ...prev, [statement._id]: !prev[statement._id] }))
                }
                style={styles.expandBtn}
              >
                <Text style={styles.expandText}>
                  {isExpanded
                    ? "Show fewer rows"
                    : `Show all ${statement.extracted.length} rows`}
                </Text>
              </Pressable>
            ) : null}

            <View style={styles.confirmWrap}>
              <GoldButton
                label={
                  statement.extracted.length
                    ? "Confirm Extracted Transactions"
                    : "Dismiss Empty Statement"
                }
                onPress={() =>
                  statement.extracted.length
                    ? void confirmStatement(statement)
                    : void dismissStatement(statement)
                }
                loading={busy}
              />
            </View>
          </View>
        );
      })}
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
    gap: 10,
  },
  sectionTitle: {
    color: darkGoldTheme.textPrimary,
    fontSize: 17,
    fontWeight: "800",
    letterSpacing: -0.3,
  },
  uploadPill: {
    backgroundColor: "rgba(229, 184, 75, 0.14)",
    borderWidth: 1,
    borderColor: darkGoldTheme.cardBorderStrong,
    borderRadius: radii.pill,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  uploadPillText: {
    color: darkGoldTheme.goldBright,
    fontSize: 12,
    fontWeight: "800",
  },
  statementCard: {
    backgroundColor: darkGoldTheme.card,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: darkGoldTheme.cardBorderStrong,
    padding: 16,
    marginTop: 12,
  },
  failedCard: {
    borderColor: "rgba(248, 113, 113, 0.4)",
  },
  statementHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    marginBottom: 8,
  },
  statementTitle: {
    flex: 1,
    color: darkGoldTheme.textPrimary,
    fontSize: 15,
    fontWeight: "800",
  },
  reviewBadge: {
    backgroundColor: "rgba(229, 184, 75, 0.16)",
    borderRadius: radii.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  processingBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(229, 184, 75, 0.16)",
    borderRadius: radii.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  reviewBadgeText: {
    color: darkGoldTheme.goldBright,
    fontSize: 11,
    fontWeight: "700",
  },
  failedBadge: {
    backgroundColor: "rgba(248, 113, 113, 0.16)",
    borderRadius: radii.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  failedBadgeText: {
    color: darkGoldTheme.danger,
    fontSize: 11,
    fontWeight: "700",
  },
  statusSubText: {
    color: darkGoldTheme.textSecondary,
    fontSize: 13,
    lineHeight: 18,
  },
  failedReason: {
    color: darkGoldTheme.danger,
    fontSize: 13,
    lineHeight: 18,
  },
  actionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 12,
  },
  secondaryBtn: {
    backgroundColor: "rgba(229, 184, 75, 0.16)",
    borderWidth: 1,
    borderColor: darkGoldTheme.cardBorderStrong,
    borderRadius: radii.pill,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  secondaryBtnText: {
    color: darkGoldTheme.goldBright,
    fontSize: 12,
    fontWeight: "800",
  },
  ghostDangerBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  ghostDangerText: {
    color: darkGoldTheme.textMuted,
    fontSize: 12,
    fontWeight: "700",
  },
  statementRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: "rgba(218, 168, 66, 0.10)",
    gap: 10,
  },
  statementRowLeft: {
    flex: 1,
  },
  statementRowDesc: {
    color: darkGoldTheme.textPrimary,
    fontSize: 13,
    fontWeight: "600",
  },
  statementRowMeta: {
    color: darkGoldTheme.textMuted,
    fontSize: 11,
    marginTop: 2,
  },
  statementRowAmount: {
    fontSize: 13,
    fontWeight: "800",
  },
  txExpense: {
    color: darkGoldTheme.danger,
  },
  txIncome: {
    color: darkGoldTheme.goldBright,
  },
  editRowCard: {
    borderTopWidth: 1,
    borderTopColor: "rgba(218, 168, 66, 0.16)",
    paddingVertical: 10,
    gap: 8,
  },
  editInput: {
    backgroundColor: darkGoldTheme.inputBg,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: darkGoldTheme.inputBorder,
    color: darkGoldTheme.textPrimary,
    fontSize: 13,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  editSplit: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  editAmountInput: {
    flex: 1,
  },
  catChipWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  miniPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radii.pill,
    backgroundColor: "rgba(255, 248, 228, 0.05)",
    borderWidth: 1,
    borderColor: darkGoldTheme.inputBorder,
  },
  miniPillActive: {
    backgroundColor: darkGoldTheme.goldBright,
    borderColor: "#FBE6A2",
  },
  miniPillText: {
    color: darkGoldTheme.textSecondary,
    fontSize: 11,
    fontWeight: "700",
  },
  miniPillTextActive: {
    color: darkGoldTheme.textOnGold,
    fontWeight: "800",
  },
  expandBtn: {
    alignSelf: "center",
    paddingVertical: 8,
  },
  expandText: {
    color: darkGoldTheme.goldBright,
    fontSize: 12,
    fontWeight: "700",
  },
  confirmWrap: {
    marginTop: 6,
  },
});
