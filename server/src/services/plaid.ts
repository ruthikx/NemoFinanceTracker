import crypto from "node:crypto";
import { Plaid, PlaidClient, PlaidEnvironment } from "plaid";
import { CreditCard, PlaidItem, Transaction } from "../models";
import { checkBudgetNotifications } from "./notifications";
import { categoryForDescription, transactionFingerprint } from "./statementParser";

const ENCRYPTION_PREFIX = "v1";

function resolveEncryptionKey(explicitSecret?: string): Buffer {
  const raw =
    explicitSecret ??
    process.env.PLAID_TOKEN_ENCRYPTION_KEY ??
    (process.env.JWT_ACCESS_SECRET ? `nemo-plaid:${process.env.JWT_ACCESS_SECRET}` : undefined);
  if (!raw) {
    throw new Error("PLAID_TOKEN_ENCRYPTION_KEY or JWT_ACCESS_SECRET must be configured");
  }
  return crypto.createHash("sha256").update(raw).digest();
}

/**
 * Encrypt a Plaid access_token with AES-256-GCM before storing in MongoDB.
 */
export function encryptAccessToken(accessToken: string, secret?: string): string {
  const key = resolveEncryptionKey(secret);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(accessToken, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [
    ENCRYPTION_PREFIX,
    iv.toString("base64url"),
    tag.toString("base64url"),
    encrypted.toString("base64url"),
  ].join(".");
}

/**
 * Decrypt a stored Plaid access_token encrypted by encryptAccessToken.
 */
export function decryptAccessToken(payload: string, secret?: string): string {
  const [version, ivB64, tagB64, dataB64] = payload.split(".");
  if (version !== ENCRYPTION_PREFIX || !ivB64 || !tagB64 || !dataB64) {
    throw new Error("Invalid encrypted Plaid token format");
  }
  const key = resolveEncryptionKey(secret);
  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    key,
    Buffer.from(ivB64, "base64url"),
  );
  decipher.setAuthTag(Buffer.from(tagB64, "base64url"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataB64, "base64url")),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}

export function isPlaidConfigured(): boolean {
  return Boolean(process.env.PLAID_CLIENT_ID?.trim() && process.env.PLAID_SECRET?.trim());
}

function getPlaidEnv(): PlaidEnvironment {
  return process.env.PLAID_ENV === "production"
    ? PlaidEnvironment.Production
    : PlaidEnvironment.Sandbox;
}

function getPlaidClient(): PlaidClient {
  if (!isPlaidConfigured()) {
    throw new PlaidNotConfiguredError();
  }
  return new PlaidClient({
    environment: getPlaidEnv(),
    clientId: process.env.PLAID_CLIENT_ID!.trim(),
    secret: process.env.PLAID_SECRET!.trim(),
  });
}

export class PlaidNotConfiguredError extends Error {
  status = 503;
  code = "PLAID_NOT_CONFIGURED";
  constructor() {
    super(
      "Plaid Sandbox credentials are not configured on the server. Add PLAID_CLIENT_ID and PLAID_SECRET to server/.env, or add a card manually.",
    );
  }
}

function getCountryCodes(): Plaid.CountryCode[] {
  const raw = process.env.PLAID_COUNTRY_CODES ?? "US";
  const codes = raw
    .split(",")
    .map((item) => item.trim().toUpperCase())
    .filter(Boolean);
  return (codes.length ? codes : ["US"]) as Plaid.CountryCode[];
}

export function mapPlaidCategory(input: {
  primary?: string | null;
  detailed?: string | null;
  description: string;
}): string {
  const primary = (input.primary ?? "").toUpperCase();
  const detailed = (input.detailed ?? "").toUpperCase();

  if (primary === "FOOD_AND_DRINK") return "food";
  if (primary === "TRANSPORTATION" || primary === "TRAVEL") return "transport";
  if (primary === "RENT_AND_UTILITIES") {
    return detailed === "RENT_AND_UTILITIES_RENT" ? "housing" : "utilities";
  }
  if (primary === "HOME_IMPROVEMENT") return "housing";
  if (primary === "MEDICAL") return "health";
  if (primary === "ENTERTAINMENT") return "entertainment";
  if (primary === "GENERAL_MERCHANDISE") return "shopping";
  if (primary === "GENERAL_SERVICES" && detailed.includes("EDUCATION")) return "education";
  if (primary === "PERSONAL_CARE") return "health";

  return categoryForDescription(input.description);
}

/**
 * On Plaid credit accounts, outflows (purchases) are positive and repayments/refunds
 * are negative. Exclude bill repayments and transfers so dashboard expenses stay accurate.
 */
export function isCreditCardPaymentOrInflow(tx: {
  amount: number;
  primaryCategory?: string | null;
  detailedCategory?: string | null;
  name?: string | null;
}): boolean {
  if (tx.amount <= 0) return true;
  const primary = (tx.primaryCategory ?? "").toUpperCase();
  const detailed = (tx.detailedCategory ?? "").toUpperCase();
  if (primary === "LOAN_PAYMENTS" || detailed.includes("CREDIT_CARD_PAYMENT")) return true;
  if (primary === "TRANSFER_IN" || primary === "INCOME") return true;
  if (/\b(credit card payment|autopay payment|thank you.*payment)\b/i.test(tx.name ?? "")) {
    return true;
  }
  return false;
}

export function formatCardView<
  T extends {
    currentBalance?: number | null;
    creditLimit?: number | null;
    availableCredit?: number | null;
  },
>(card: T) {
  const balance = Math.max(0, Number(card.currentBalance ?? 0));
  const limit = Math.max(0, Number(card.creditLimit ?? 0));
  const availableCredit =
    typeof card.availableCredit === "number"
      ? Math.max(0, card.availableCredit)
      : limit > 0
        ? Math.max(0, limit - balance)
        : null;
  const utilizationPercent = limit > 0 ? Math.round((balance / limit) * 100) : null;
  return {
    ...card,
    currentBalance: balance,
    creditLimit: limit,
    availableCredit,
    utilizationPercent,
  };
}

export function summarizeCreditCards(
  cards: Array<{ currentBalance?: number | null; creditLimit?: number | null }>,
) {
  const totalBalance = cards.reduce((sum, card) => sum + Math.max(0, card.currentBalance ?? 0), 0);
  const totalLimit = cards.reduce((sum, card) => sum + Math.max(0, card.creditLimit ?? 0), 0);
  const totalAvailable = cards.reduce((sum, card) => {
    const limit = Math.max(0, card.creditLimit ?? 0);
    const balance = Math.max(0, card.currentBalance ?? 0);
    return sum + (limit > 0 ? Math.max(0, limit - balance) : 0);
  }, 0);
  const utilizationPercent = totalLimit > 0 ? Math.round((totalBalance / totalLimit) * 100) : null;
  return {
    count: cards.length,
    totalBalance,
    totalLimit,
    totalAvailable,
    utilizationPercent,
  };
}

export async function createPlaidLinkToken(params: {
  userId: string;
  platform?: "android" | "ios" | "web";
}) {
  const client = getPlaidClient();
  const request: Plaid.LinkTokenCreateRequest = {
    user: { client_user_id: params.userId },
    client_name: "Nemo",
    products: [Plaid.Products.Transactions],
    optional_products: [Plaid.Products.Liabilities],
    country_codes: getCountryCodes(),
    language: "en",
    account_filters: {
      credit: {
        account_subtypes: [Plaid.CreditAccountSubtype.CreditCard],
      },
    },
  };

  if (params.platform === "android") {
    request.android_package_name =
      process.env.PLAID_ANDROID_PACKAGE_NAME?.trim() || "com.ruthikx.nemo";
  } else if (process.env.PLAID_REDIRECT_URI?.trim()) {
    request.redirect_uri = process.env.PLAID_REDIRECT_URI.trim();
  }

  const response = await client.link.createToken(request);
  return {
    linkToken: response.link_token,
    expiration: response.expiration,
    environment: process.env.PLAID_ENV === "production" ? "production" : "sandbox",
  };
}

function pickPrimaryApr(liability?: Plaid.CreditCardLiability): number | undefined {
  if (!liability?.aprs?.length) return undefined;
  const purchase = liability.aprs.find((item) => item.apr_type === "purchase_apr");
  const candidate = purchase ?? liability.aprs[0];
  return typeof candidate?.apr_percentage === "number" ? candidate.apr_percentage : undefined;
}

async function fetchAccountsAndLiabilities(client: PlaidClient, accessToken: string) {
  try {
    const res = await client.liabilities.get({ access_token: accessToken });
    return {
      accounts: res.accounts,
      creditLiabilities: res.liabilities?.credit ?? [],
    };
  } catch {
    const res = await client.accounts.get({ access_token: accessToken });
    return {
      accounts: res.accounts,
      creditLiabilities: [] as Plaid.CreditCardLiability[],
    };
  }
}

async function upsertPlaidCreditCards(params: {
  userId: string;
  plaidItemId: unknown;
  institutionName?: string;
  accounts: Plaid.AccountBase[];
  creditLiabilities: Plaid.CreditCardLiability[];
}) {
  const creditAccounts = params.accounts.filter((account) => account.type === "credit");
  const liabilityByAccount = new Map<string, Plaid.CreditCardLiability>();
  for (const liability of params.creditLiabilities) {
    if (liability.account_id) {
      liabilityByAccount.set(liability.account_id, liability);
    }
  }

  const savedCards = [];
  const now = new Date();

  for (const account of creditAccounts) {
    const liability = liabilityByAccount.get(account.account_id);
    const currentBalance = Math.max(0, account.balances.current ?? 0);
    const creditLimit = Math.max(0, account.balances.limit ?? 0);
    const availableCredit =
      typeof account.balances.available === "number"
        ? Math.max(0, account.balances.available)
        : creditLimit > 0
          ? Math.max(0, creditLimit - currentBalance)
          : undefined;
    const nextPaymentDueDate = liability?.next_payment_due_date
      ? new Date(liability.next_payment_due_date)
      : undefined;

    const card = await CreditCard.findOneAndUpdate(
      { userId: params.userId, plaidAccountId: account.account_id },
      {
        $set: {
          source: "plaid",
          plaidItemId: params.plaidItemId,
          plaidAccountId: account.account_id,
          name: account.name || "Credit Card",
          officialName: account.official_name ?? undefined,
          issuer: params.institutionName ?? "",
          mask: account.mask ?? undefined,
          currency: account.balances.iso_currency_code ?? "USD",
          currentBalance,
          creditLimit,
          availableCredit,
          lastStatementBalance: liability?.last_statement_balance ?? undefined,
          minimumPaymentDue: liability?.minimum_payment_amount ?? undefined,
          nextPaymentDueDate:
            nextPaymentDueDate && !Number.isNaN(nextPaymentDueDate.getTime())
              ? nextPaymentDueDate
              : undefined,
          apr: pickPrimaryApr(liability),
          lastSyncedAt: now,
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    ).lean();

    savedCards.push(card);
  }

  return savedCards;
}

export async function syncPlaidItem(params: {
  userId: string;
  plaidItemId: string;
}) {
  const client = getPlaidClient();
  const item = await PlaidItem.findOne({ _id: params.plaidItemId, userId: params.userId });
  if (!item) {
    throw new Error("Linked card connection not found");
  }

  const accessToken = decryptAccessToken(item.encryptedAccessToken);
  const { accounts, creditLiabilities } = await fetchAccountsAndLiabilities(client, accessToken);
  const cards = await upsertPlaidCreditCards({
    userId: params.userId,
    plaidItemId: item._id,
    institutionName: item.institutionName ?? undefined,
    accounts,
    creditLiabilities,
  });

  const cardByAccountId = new Map<string, string>();
  for (const card of cards) {
    if (card?.plaidAccountId) {
      cardByAccountId.set(card.plaidAccountId, String(card._id));
    }
  }

  let cursor = item.transactionsCursor || "";
  let hasMore = true;
  let pages = 0;
  let addedCount = 0;
  const affectedMonths = new Set<string>();

  try {
    while (hasMore && pages < 10) {
      const syncRes = await client.transactions.sync({
        access_token: accessToken,
        cursor: cursor || undefined,
        count: 100,
      });

      for (const tx of syncRes.added) {
        const cardId = cardByAccountId.get(tx.account_id);
        if (!cardId) continue;
        if (
          isCreditCardPaymentOrInflow({
            amount: tx.amount,
            primaryCategory: tx.personal_finance_category?.primary,
            detailedCategory: tx.personal_finance_category?.detailed,
            name: tx.merchant_name ?? tx.name,
          })
        ) {
          continue;
        }

        const date = new Date(tx.authorized_date ?? tx.date);
        if (Number.isNaN(date.getTime())) continue;
        const description = (tx.merchant_name || tx.name || "Card purchase").trim().slice(0, 300);
        const amount = Math.round(tx.amount * 100) / 100;
        const category = mapPlaidCategory({
          primary: tx.personal_finance_category?.primary,
          detailed: tx.personal_finance_category?.detailed,
          description,
        });
        const fingerprint = transactionFingerprint({
          date,
          amount,
          type: "expense",
          description,
        });

        const result = await Transaction.updateOne(
          { userId: params.userId, plaidTransactionId: tx.transaction_id },
          {
            $setOnInsert: {
              userId: params.userId,
              type: "expense",
              amount,
              category,
              description,
              date,
              origin: "plaid",
              cardId,
              plaidTransactionId: tx.transaction_id,
              fingerprint,
            },
          },
          { upsert: true },
        );

        if (result.upsertedCount > 0) {
          addedCount += 1;
          affectedMonths.add(date.toISOString().slice(0, 7));
        }
      }

      if (syncRes.removed.length) {
        const removedIds = syncRes.removed
          .map((item) => item.transaction_id)
          .filter((id): id is string => Boolean(id));
        if (removedIds.length) {
          await Transaction.deleteMany({
            userId: params.userId,
            plaidTransactionId: { $in: removedIds },
          });
        }
      }

      cursor = syncRes.next_cursor;
      hasMore = syncRes.has_more;
      pages += 1;
    }

    item.transactionsCursor = cursor;
  } catch (err) {
    // Transactions may return PRODUCT_NOT_READY right after initial link; keep card balances saved.
    console.warn("Plaid transactions.sync deferred:", err instanceof Error ? err.message : err);
  }

  item.lastSyncedAt = new Date();
  item.status = "active";
  await item.save();

  for (const month of affectedMonths) {
    void checkBudgetNotifications(params.userId, month).catch((err) =>
      console.error("Budget notification check failed", err),
    );
  }

  return {
    cards: cards.map((card) => formatCardView(card)),
    addedTransactions: addedCount,
  };
}

export async function exchangePlaidPublicToken(params: {
  userId: string;
  publicToken: string;
  institutionId?: string;
  institutionName?: string;
}) {
  const client = getPlaidClient();
  const exchange = await client.item.exchangePublicToken({
    public_token: params.publicToken,
  });

  const encryptedAccessToken = encryptAccessToken(exchange.access_token);
  const item = await PlaidItem.findOneAndUpdate(
    { itemId: exchange.item_id },
    {
      $set: {
        userId: params.userId,
        itemId: exchange.item_id,
        institutionId: params.institutionId,
        institutionName: params.institutionName,
        encryptedAccessToken,
        status: "active",
      },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  );

  const synced = await syncPlaidItem({
    userId: params.userId,
    plaidItemId: String(item._id),
  });

  return synced;
}

export async function removeCardAndCleanup(params: { userId: string; cardId: string }) {
  const card = await CreditCard.findOneAndDelete({
    _id: params.cardId,
    userId: params.userId,
  }).lean();
  if (!card) return null;

  if (card.plaidItemId) {
    const remaining = await CreditCard.countDocuments({
      userId: params.userId,
      plaidItemId: card.plaidItemId,
    });
    if (remaining === 0) {
      const item = await PlaidItem.findOneAndDelete({
        _id: card.plaidItemId,
        userId: params.userId,
      }).lean();
      if (item && isPlaidConfigured()) {
        try {
          const client = getPlaidClient();
          await client.item.remove({ access_token: decryptAccessToken(item.encryptedAccessToken) });
        } catch (err) {
          console.warn("Plaid item.remove failed:", err instanceof Error ? err.message : err);
        }
      }
    }
  }

  return card;
}
