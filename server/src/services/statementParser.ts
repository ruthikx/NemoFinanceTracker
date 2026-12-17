import crypto from "node:crypto";
import { z } from "zod";

export type PdfTextItem = {
  str?: string;
  hasEOL?: boolean;
  transform?: number[];
};

export type ExtractedStatementTransaction = {
  date: Date;
  description: string;
  amount: number;
  type: "income" | "expense";
  category: string;
  confidence: number;
};

const MONTHS: Record<string, number> = {
  jan: 0,
  january: 0,
  feb: 1,
  february: 1,
  mar: 2,
  march: 2,
  apr: 3,
  april: 3,
  may: 4,
  jun: 5,
  june: 5,
  jul: 6,
  july: 6,
  aug: 7,
  august: 7,
  sep: 8,
  sept: 8,
  september: 8,
  oct: 9,
  october: 9,
  nov: 10,
  november: 10,
  dec: 11,
  december: 11,
};

export function categoryForDescription(description: string): string {
  const text = description.toLowerCase();
  if (/rent|lease|mortgage|property|society|maintenance/.test(text)) return "housing";
  if (/restaurant|cafe|coffee|grocery|groceries|market|uber eats|zomato|swiggy|blinkit|zepto|instamart|dining|bakery/.test(text)) return "food";
  if (/uber|ola|rapido|metro|bus|fuel|petrol|diesel|parking|toll|irctc|flight|indigo|airlines/.test(text)) return "transport";
  if (/electric|electricity|water|gas|internet|broadband|mobile|phone|airtel|jio|vi\b|recharge|billdesk/.test(text)) return "utilities";
  if (/hospital|clinic|pharmacy|medicine|doctor|apollo|pharmeasy|1mg|medplus|lab/.test(text)) return "health";
  if (/amazon|flipkart|myntra|ajio|shopping|mall|retail|nykaa|decathlon/.test(text)) return "shopping";
  if (/netflix|spotify|prime|hotstar|cinema|movie|bookmyshow|subscription|youtube/.test(text)) return "entertainment";
  if (/school|college|course|tuition|education|udemy|coursera/.test(text)) return "education";
  return "other";
}

/**
 * Reconstruct visual lines from pdfjs text items using Y-coordinates (transform[5])
 * and left-to-right X ordering (transform[4]), falling back to hasEOL when transforms
 * are absent.
 */
export function reconstructLinesFromPdfItems(items: PdfTextItem[]): string[] {
  const positioned = items.filter(
    (item) => typeof item.str === "string" && item.str.trim().length > 0,
  );
  if (!positioned.length) return [];

  const hasTransforms = positioned.every(
    (item) => Array.isArray(item.transform) && item.transform.length >= 6 && Number.isFinite(item.transform[5]),
  );

  if (!hasTransforms) {
    const lines: string[] = [];
    let current: string[] = [];
    for (const item of items) {
      const str = typeof item.str === "string" ? item.str.trim() : "";
      if (str) current.push(str);
      if (item.hasEOL) {
        const joined = current.join(" ").replace(/\s+/g, " ").trim();
        if (joined) lines.push(joined);
        current = [];
      }
    }
    const tail = current.join(" ").replace(/\s+/g, " ").trim();
    if (tail) lines.push(tail);
    return lines;
  }

  const rows: Array<{ y: number; chunks: Array<{ x: number; str: string }> }> = [];
  const yTolerance = 2.5;

  for (const item of positioned) {
    const y = item.transform![5];
    const x = Number.isFinite(item.transform![4]) ? item.transform![4] : 0;
    const str = item.str!.trim();

    let bestRow: (typeof rows)[number] | undefined;
    let bestDiff = Infinity;
    for (const row of rows) {
      const diff = Math.abs(row.y - y);
      if (diff <= yTolerance && diff < bestDiff) {
        bestDiff = diff;
        bestRow = row;
      }
    }

    if (bestRow) {
      bestRow.chunks.push({ x, str });
    } else {
      rows.push({ y, chunks: [{ x, str }] });
    }
  }

  rows.sort((a, b) => b.y - a.y);

  return rows
    .map((row) =>
      row.chunks
        .sort((a, b) => a.x - b.x)
        .map((chunk) => chunk.str)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim(),
    )
    .filter(Boolean);
}

const NUMERIC_DATE_RE = /\b(\d{4}[\/.-]\d{1,2}[\/.-]\d{1,2}|\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4})\b/;
const TEXT_DATE_RE = /\b(\d{1,2}[\s/-](?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*[\s/,-]+\d{2,4}|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\s+\d{1,2},?\s+\d{2,4})\b/i;

function normalizeYear(year: number): number {
  if (year < 100) return 2000 + year;
  return year;
}

function buildValidDate(year: number, monthIndex: number, day: number): Date | null {
  if (monthIndex < 0 || monthIndex > 11 || day < 1 || day > 31 || year < 1990 || year > 2100) {
    return null;
  }
  const date = new Date(Date.UTC(year, monthIndex, day));
  if (
    Number.isNaN(date.getTime()) ||
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== monthIndex ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return date;
}

function parseMatchedDate(raw: string): Date | null {
  const textMatch = raw.match(TEXT_DATE_RE);
  if (textMatch) {
    const tokens = textMatch[1].replace(/,/g, " ").split(/[\s/-]+/).filter(Boolean);
    if (tokens.length === 3) {
      const m0 = MONTHS[tokens[0].toLowerCase()];
      const m1 = MONTHS[tokens[1].toLowerCase()];
      if (m1 !== undefined) {
        return buildValidDate(normalizeYear(Number(tokens[2])), m1, Number(tokens[0]));
      }
      if (m0 !== undefined) {
        return buildValidDate(normalizeYear(Number(tokens[2])), m0, Number(tokens[1]));
      }
    }
  }

  const numMatch = raw.match(NUMERIC_DATE_RE);
  if (!numMatch) return null;
  const parts = numMatch[1].split(/[\/.-]/).map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;

  if (parts[0] > 999) {
    return buildValidDate(parts[0], parts[1] - 1, parts[2]);
  }
  // Support DD/MM/YYYY (default) with fallback to MM/DD/YYYY if middle > 12
  const year = normalizeYear(parts[2]);
  if (parts[1] > 12 && parts[0] <= 12) {
    return buildValidDate(year, parts[0] - 1, parts[1]);
  }
  return buildValidDate(year, parts[1] - 1, parts[0]);
}

type ParsedAmountToken = {
  raw: string;
  value: number;
  tag: "cr" | "dr" | null;
};

const SUMMARY_OR_HEADER_RE =
  /^(?:opening|closing|available|ledger|total)\s+balance\b|\b(?:brought|carried)\s+forward\b|\bstatement\s+(?:period|from|summary)\b|\bpage\s+\d+\s+of\s+\d+\b|\bdate\b.*\bdescription\b.*\b(?:amount|balance|debit|credit)\b/i;

function extractMoneyTokens(lineWithoutDate: string): ParsedAmountToken[] {
  // Strip slash/hyphenated reference IDs like UPI/434712345678/MERCHANT so ref numbers aren't misread as amounts.
  const sanitized = lineWithoutDate.replace(/\b(?:UPI|IMPS|NEFT|RTGS)[/\s-]+\d{6,}(?:[/\s-]+\S+)?/gi, " ");
  const tokenRe =
    /(?:^|\s)((?:(?:₹|INR|Rs\.?)\s*)?[+-]?\d{1,3}(?:,\d{2,3})*(?:\.\d{1,2})?|(?:(?:₹|INR|Rs\.?)\s*)?[+-]?\d+(?:\.\d{1,2}))(?:\s*(Cr|Dr))?(?=\s|$)/gi;

  const tokens: ParsedAmountToken[] = [];
  let match: RegExpExecArray | null;
  while ((match = tokenRe.exec(sanitized)) !== null) {
    const rawNum = match[1];
    const hasCurrencyOrDecimalOrComma = /(?:₹|INR|Rs\.?|,|\.\d{1,2})/i.test(rawNum);
    const digitsOnly = rawNum.replace(/[^\d]/g, "");
    // Ignore bare long integers (>= 7 digits without decimal/comma/currency) as likely reference/account numbers.
    if (!hasCurrencyOrDecimalOrComma && digitsOnly.length >= 7) {
      continue;
    }
    const cleaned = rawNum.replace(/(?:₹|INR|Rs\.?|\s|,)/gi, "");
    const num = Number(cleaned);
    if (!Number.isFinite(num) || num <= 0) continue;
    const tagRaw = match[2]?.toLowerCase();
    const tag: "cr" | "dr" | null =
      tagRaw === "cr" || rawNum.trim().startsWith("+")
        ? "cr"
        : tagRaw === "dr" || rawNum.trim().startsWith("-")
          ? "dr"
          : null;
    tokens.push({ raw: match[0].trim(), value: Math.abs(num), tag });
  }
  return tokens;
}

export function parseStatementLines(text: string): ExtractedStatementTransaction[] {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);

  const transactions: ExtractedStatementTransaction[] = [];

  for (const line of lines) {
    if (SUMMARY_OR_HEADER_RE.test(line)) continue;

    const textDateMatch = line.match(TEXT_DATE_RE);
    const numDateMatch = line.match(NUMERIC_DATE_RE);
    const matchedDateStr = textDateMatch?.[1] ?? numDateMatch?.[1];
    if (!matchedDateStr) continue;

    const parsedDate = parseMatchedDate(matchedDateStr);
    if (!parsedDate) continue;

    let lineWithoutDate = line.replace(matchedDateStr, " ").replace(/\s+/g, " ").trim();
    // Strip an optional secondary value-date if present on the same row.
    const secondDate = lineWithoutDate.match(TEXT_DATE_RE)?.[1] ?? lineWithoutDate.match(NUMERIC_DATE_RE)?.[1];
    if (secondDate && parseMatchedDate(secondDate)) {
      lineWithoutDate = lineWithoutDate.replace(secondDate, " ").replace(/\s+/g, " ").trim();
    }

    const tokens = extractMoneyTokens(lineWithoutDate);
    if (!tokens.length) continue;

    // On bank statements with [Debit/Credit, Balance] or [Debit, Credit, Balance],
    // the trailing token is almost always the running balance when 2+ amounts appear.
    let chosen: ParsedAmountToken;
    if (tokens.length >= 2) {
      const nonBalance = tokens.slice(0, -1);
      chosen = nonBalance[nonBalance.length - 1];
    } else {
      chosen = tokens[0];
    }

    let description = lineWithoutDate;
    for (const token of tokens) {
      description = description.replace(token.raw, " ");
    }
    description = description
      .replace(/(?:^|\s)0+(?:\.0{1,2})?(?=\s|$)/g, " ")
      .replace(/\b(?:Cr|Dr)\b/gi, " ")
      .replace(/^[\s|:-]+|[\s|:-]+$/g, "")
      .replace(/\s+/g, " ")
      .trim();

    if (!description && tokens.length >= 2) {
      description = "Bank transaction";
    }

    const lower = line.toLowerCase();
    const isIncome =
      chosen.tag === "cr" ||
      (chosen.tag !== "dr" &&
        /\b(?:salary|payroll|credit|credited|deposit|refund|interest|cashback|dividend|neft cr|imps cr)\b/.test(lower));

    transactions.push({
      date: parsedDate,
      description: (description || "Bank transaction").slice(0, 300),
      amount: chosen.value,
      type: isIncome ? "income" : "expense",
      category: isIncome ? "income" : categoryForDescription(description),
      confidence: tokens.length >= 2 ? 0.8 : 0.72,
    });
  }

  return transactions;
}

const llmRowSchema = z.object({
  date: z.string().min(4),
  description: z.string().max(300).default("Bank transaction"),
  amount: z.number().finite().positive(),
  type: z.enum(["income", "expense"]),
  category: z.string().min(1).optional(),
});

export type LlmTextCompleter = (prompt: string) => Promise<string>;

export async function parseStatementWithLlm(
  text: string,
  complete: LlmTextCompleter,
): Promise<ExtractedStatementTransaction[]> {
  const excerpt = text.trim().slice(0, 12_000);
  if (excerpt.length < 20) return [];

  const prompt = [
    "Extract bank transactions from the statement text below.",
    "Return ONLY valid JSON: an array of objects with keys date (YYYY-MM-DD), description, amount (positive number), type ('income' or 'expense'), category (one of housing, food, transport, utilities, health, shopping, entertainment, education, income, other).",
    "Ignore opening/closing balance lines, headers, and page numbers. If none found, return [].",
    "",
    excerpt,
  ].join("\n");

  const raw = await complete(prompt);
  const jsonMatch = raw.match(/\[[\s\S]*\]/);
  if (!jsonMatch) return [];

  const parsedJson = JSON.parse(jsonMatch[0]) as unknown;
  const rows = z.array(llmRowSchema).safeParse(parsedJson);
  if (!rows.success) return [];

  return rows.data.flatMap((row) => {
    const date = parseMatchedDate(row.date) ?? new Date(row.date);
    if (Number.isNaN(date.getTime())) return [];
    const desc = row.description.trim() || "Bank transaction";
    const category =
      row.type === "income"
        ? "income"
        : row.category?.trim() || categoryForDescription(desc);
    return [
      {
        date,
        description: desc.slice(0, 300),
        amount: row.amount,
        type: row.type,
        category,
        confidence: 0.65,
      },
    ];
  });
}

export function transactionFingerprint(input: {
  date: Date;
  amount: number;
  type: "income" | "expense";
  description: string;
}): string {
  return crypto
    .createHash("sha256")
    .update(
      [
        input.date.toISOString().slice(0, 10),
        input.amount,
        input.type,
        input.description.toLowerCase().replace(/\s+/g, " ").trim(),
      ].join("|"),
    )
    .digest("hex");
}
