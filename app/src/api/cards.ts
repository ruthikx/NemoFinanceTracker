import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";
import type { LinkExit, LinkSuccess } from "react-native-plaid-link-sdk";
import { apiRequest } from "./client";

export type CreditCardRecord = {
  _id: string;
  source: "plaid" | "manual";
  name: string;
  officialName?: string;
  issuer: string;
  mask?: string;
  currency: string;
  currentBalance: number;
  creditLimit: number;
  availableCredit: number | null;
  utilizationPercent: number | null;
  lastStatementBalance?: number;
  minimumPaymentDue?: number;
  nextPaymentDueDate?: string;
  dueDayOfMonth?: number;
  apr?: number;
  lastSyncedAt?: string;
};

export type CreditCardSummary = {
  count: number;
  totalBalance: number;
  totalLimit: number;
  totalAvailable: number;
  utilizationPercent: number | null;
};

export type CardsResponse = {
  cards: CreditCardRecord[];
  summary: CreditCardSummary;
  plaidConfigured: boolean;
};

export type ManualCardInput = {
  name: string;
  issuer?: string;
  mask?: string;
  currency?: string;
  currentBalance: number;
  creditLimit: number;
  dueDayOfMonth?: number;
  apr?: number;
};

export function formatCardMoney(amount: number, currency = "INR"): string {
  const code = currency.toUpperCase();
  const symbol = code === "USD" ? "$" : code === "GBP" ? "£" : code === "EUR" ? "€" : "₹";
  const locale = code === "INR" ? "en-IN" : "en-US";
  const abs = Math.abs(Math.round(amount)).toLocaleString(locale);
  return amount < 0 ? `-${symbol}${abs}` : `${symbol}${abs}`;
}

export function isPlaidNativeAvailable(): boolean {
  if (Platform.OS === "web") return false;
  return Boolean(requireOptionalNativeModule("ReactNativePlaidLinkSdk"));
}

export async function listCards(token: string): Promise<CardsResponse> {
  return apiRequest<CardsResponse>("/cards", { token });
}

export async function createManualCard(
  input: ManualCardInput,
  token: string,
): Promise<{ card: CreditCardRecord }> {
  return apiRequest<{ card: CreditCardRecord }>("/cards", {
    method: "POST",
    token,
    body: input,
  });
}

export async function updateManualCard(
  id: string,
  input: Partial<ManualCardInput>,
  token: string,
): Promise<{ card: CreditCardRecord }> {
  return apiRequest<{ card: CreditCardRecord }>(`/cards/${id}`, {
    method: "PATCH",
    token,
    body: input,
  });
}

export async function deleteCard(id: string, token: string): Promise<{ ok: boolean }> {
  return apiRequest<{ ok: boolean }>(`/cards/${id}`, {
    method: "DELETE",
    token,
  });
}

export async function syncPlaidCard(
  id: string,
  token: string,
): Promise<{ cards: CreditCardRecord[]; addedTransactions: number }> {
  return apiRequest<{ cards: CreditCardRecord[]; addedTransactions: number }>(`/cards/${id}/sync`, {
    method: "POST",
    token,
  });
}

export async function createPlaidLinkToken(
  token: string,
): Promise<{ linkToken: string; expiration: string; environment: string }> {
  const platform =
    Platform.OS === "android" ? "android" : Platform.OS === "ios" ? "ios" : "web";
  return apiRequest<{ linkToken: string; expiration: string; environment: string }>(
    "/plaid/link-token",
    {
      method: "POST",
      token,
      body: { platform },
    },
  );
}

export async function exchangePlaidPublicToken(
  payload: {
    publicToken: string;
    institution?: { id?: string; name?: string };
  },
  token: string,
): Promise<{ cards: CreditCardRecord[]; addedTransactions: number }> {
  return apiRequest<{ cards: CreditCardRecord[]; addedTransactions: number }>(
    "/plaid/exchange-token",
    {
      method: "POST",
      token,
      body: payload,
    },
  );
}

/**
 * Opens Plaid Link using the v13 session API when running in a custom native dev build.
 * Returns null if the user cancelled without error.
 */
export async function openPlaidCardLink(linkToken: string): Promise<LinkSuccess | null> {
  if (!isPlaidNativeAvailable()) {
    throw new Error(
      "Plaid Link requires a custom native build (npx expo run:android or npx expo run:ios). Use Manual Entry in Expo Go or Web.",
    );
  }

  const { createPlaidLinkSession } = await import("react-native-plaid-link-sdk");

  return new Promise<LinkSuccess | null>((resolve, reject) => {
    let settled = false;

    void createPlaidLinkSession({
      token: linkToken,
      onSuccess: (success: LinkSuccess) => {
        if (settled) return;
        settled = true;
        resolve(success);
      },
      onExit: (exit: LinkExit) => {
        if (settled) return;
        settled = true;
        if (exit.error) {
          reject(
            new Error(exit.error.displayMessage || exit.error.errorMessage || "Plaid Link exited"),
          );
          return;
        }
        resolve(null);
      },
      onEvent: () => undefined,
    })
      .then((session) => session.open(true))
      .catch((err) => {
        if (settled) return;
        settled = true;
        reject(err instanceof Error ? err : new Error("Could not open Plaid Link"));
      });
  });
}
