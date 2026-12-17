import assert from "node:assert/strict";
import { calculateSafeToSpend } from "./finance";

const safeToSpend = calculateSafeToSpend({
  declaredMonthlyIncome: 60_000_00,
  recordedMonthlyIncome: 0,
  categoryExpected: 18_000_00 + 6_000_00,
  plannedGoalContributions: 5_000_00,
});

assert.equal(safeToSpend, 31_000_00);
console.log("finance example: 31,000 INR");
