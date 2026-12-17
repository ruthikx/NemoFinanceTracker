import * as DocumentPicker from "expo-document-picker";
import { apiRequest, apiUpload } from "./client";

export type ExtractedStatementRow = {
  date: string;
  description: string;
  amount: number;
  type: "income" | "expense";
  category: string;
  confidence: number;
};

export type StatementRecord = {
  _id: string;
  fileName: string;
  status: "uploaded" | "processing" | "review" | "confirmed" | "failed";
  stage?: string;
  errorCode?: string;
  periodStart?: string;
  periodEnd?: string;
  extracted: ExtractedStatementRow[];
  summary?: {
    income?: number;
    expense?: number;
    byCategory?: Record<string, number>;
  };
};

export function statementErrorMessage(errorCode?: string) {
  switch (errorCode) {
    case "PASSWORD_PROTECTED":
      return "This PDF is password-protected. Please upload an unlocked statement.";
    case "NO_TRANSACTIONS":
    case "UNREADABLE":
      return "No transactions could be read from this PDF. Scanned image PDFs are not supported yet.";
    default:
      return "Could not extract transactions from this PDF.";
  }
}

export async function pickPdfAsset(): Promise<DocumentPicker.DocumentPickerAsset | null> {
  const picked = await DocumentPicker.getDocumentAsync({
    type: ["application/pdf"],
    copyToCacheDirectory: true,
  });
  if (picked.canceled || !picked.assets?.[0]) {
    return null;
  }
  return picked.assets[0];
}

export async function uploadPdfStatement(
  asset: DocumentPicker.DocumentPickerAsset,
  token: string,
): Promise<{ statementId: string }> {
  return apiUpload<{ statementId: string }>("/statements", asset, { token });
}

export async function pollStatementUntilDone(
  statementId: string,
  token: string,
  options: { maxAttempts?: number; intervalMs?: number } = {},
): Promise<StatementRecord> {
  const maxAttempts = options.maxAttempts ?? 25;
  const intervalMs = options.intervalMs ?? 800;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const { statement } = await apiRequest<{ statement: StatementRecord }>(
      `/statements/${statementId}`,
      { token },
    );
    if (statement.status === "review" || statement.status === "confirmed" || statement.status === "failed") {
      return statement;
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }

  const { statement } = await apiRequest<{ statement: StatementRecord }>(
    `/statements/${statementId}`,
    { token },
  );
  return statement;
}
