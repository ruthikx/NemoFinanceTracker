import assert from "node:assert/strict";
import {
  decryptAccessToken,
  encryptAccessToken,
  formatCardView,
  isCreditCardPaymentOrInflow,
  mapPlaidCategory,
  summarizeCreditCards,
} from "./plaid";

const secret = "test-plaid-encryption-secret";
const encrypted = encryptAccessToken("access-sandbox-12345", secret);
assert.notEqual(encrypted, "access-sandbox-12345");
assert.equal(decryptAccessToken(encrypted, secret), "access-sandbox-12345");
assert.throws(() => decryptAccessToken(encrypted, "wrong-secret"));

assert.equal(
  mapPlaidCategory({ primary: "FOOD_AND_DRINK", description: "Starbucks" }),
  "food",
);
assert.equal(
  mapPlaidCategory({
    primary: "RENT_AND_UTILITIES",
    detailed: "RENT_AND_UTILITIES_ELECTRICITY",
    description: "ConEd",
  }),
  "utilities",
);
assert.equal(
  mapPlaidCategory({
    primary: "RENT_AND_UTILITIES",
    detailed: "RENT_AND_UTILITIES_RENT",
    description: "Apartment",
  }),
  "housing",
);
assert.equal(
  mapPlaidCategory({ primary: null, description: "Zomato order" }),
  "food",
);

assert.equal(
  isCreditCardPaymentOrInflow({ amount: -250, primaryCategory: "LOAN_PAYMENTS" }),
  true,
);
assert.equal(
  isCreditCardPaymentOrInflow({
    amount: 500,
    primaryCategory: "LOAN_PAYMENTS",
    detailedCategory: "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT",
    name: "CREDIT CARD PAYMENT THANK YOU",
  }),
  true,
);
assert.equal(
  isCreditCardPaymentOrInflow({
    amount: 42.5,
    primaryCategory: "FOOD_AND_DRINK",
    name: "Blue Bottle Coffee",
  }),
  false,
);

const cardView = formatCardView({ currentBalance: 2500, creditLimit: 10000 });
assert.equal(cardView.availableCredit, 7500);
assert.equal(cardView.utilizationPercent, 25);

const summary = summarizeCreditCards([
  { currentBalance: 2500, creditLimit: 10000 },
  { currentBalance: 5000, creditLimit: 15000 },
]);
assert.equal(summary.count, 2);
assert.equal(summary.totalBalance, 7500);
assert.equal(summary.totalLimit, 25000);
assert.equal(summary.totalAvailable, 17500);
assert.equal(summary.utilizationPercent, 30);

console.log("plaid service tests passed");
