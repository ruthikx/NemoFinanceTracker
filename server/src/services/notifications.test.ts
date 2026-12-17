import assert from "node:assert/strict";
import {
  evaluateBudgetAlerts,
  evaluateGoalAlerts,
  evaluateMonthlySummary,
  evaluateSafeToSpendReminder,
  isValidExpoPushToken,
} from "./notifications";

assert.equal(isValidExpoPushToken("ExponentPushToken[abc-123]"), true);
assert.equal(isValidExpoPushToken("ExpoPushToken[xyz_789]"), true);
assert.equal(isValidExpoPushToken("not-a-token"), false);

const budgetAlerts = evaluateBudgetAlerts({
  month: "2026-12",
  categories: [
    { category: "Food", spent: 8500, limit: 10000 },
    { category: "Travel", spent: 5200, limit: 5000 },
    { category: "Shopping", spent: 1000, limit: 5000 },
  ],
  totalSpent: 16500,
  totalLimit: 20000,
});
assert.equal(budgetAlerts.length, 3);
assert.equal(budgetAlerts[0]?.dedupeSuffix, "cat:Food:80");
assert.equal(budgetAlerts[1]?.dedupeSuffix, "cat:Travel:100");
assert.equal(budgetAlerts[2]?.dedupeSuffix, "total:80");

assert.equal(
  evaluateGoalAlerts({
    goalId: "g1",
    title: "Emergency Fund",
    savedAmount: 25000,
    targetAmount: 50000,
  })[0]?.dedupeSuffix,
  "g1:50",
);
assert.equal(
  evaluateGoalAlerts({
    goalId: "g1",
    title: "Emergency Fund",
    savedAmount: 50000,
    targetAmount: 50000,
    status: "completed",
  })[0]?.dedupeSuffix,
  "g1:100",
);

assert.ok(
  evaluateSafeToSpendReminder({
    month: "2026-12",
    safeToSpend: -1200,
    expectedIncome: 50000,
    expenses: 51200,
  })?.title.includes("alert"),
);
assert.equal(
  evaluateSafeToSpendReminder({
    month: "2026-12",
    safeToSpend: 20000,
    expectedIncome: 50000,
    expenses: 30000,
  }),
  null,
);

const summary = evaluateMonthlySummary({
  month: "2026-11",
  income: 60000,
  expenses: 42000,
  balanceSoFar: 18000,
});
assert.ok(summary?.title.includes("November 2026"));
assert.equal(
  evaluateMonthlySummary({ month: "2026-11", income: 0, expenses: 0, balanceSoFar: 0 }),
  null,
);

console.log("notifications evaluation tests passed");
