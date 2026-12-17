import { Budget, IncomeSource, Profile, SavingsGoal, Transaction } from "../models";

export type MoneyValue = { value: number; source: "actual" | "estimated" | "calculated" };

export function monthlyIncomeAmount(amount: number, frequency: string) {
  if (frequency === "weekly") return Math.round((amount * 52) / 12);
  if (frequency === "biweekly") return Math.round((amount * 26) / 12);
  if (frequency === "annual") return Math.round(amount / 12);
  return amount;
}

export function calculateSafeToSpend(params: {
  declaredMonthlyIncome: number;
  recordedMonthlyIncome: number;
  categoryExpected: number;
  plannedGoalContributions: number;
}) {
  const expectedIncome = Math.max(params.declaredMonthlyIncome, params.recordedMonthlyIncome);
  return expectedIncome - params.categoryExpected - params.plannedGoalContributions;
}

export async function getDashboard(userId: string, month: string) {
  const [startYear, startMonth] = month.split("-").map(Number);
  const start = new Date(Date.UTC(startYear, startMonth - 1, 1));
  const end = new Date(Date.UTC(startYear, startMonth, 1));

  const [transactions, sources, profile, budget, goals] = await Promise.all([
    Transaction.find({ userId, date: { $gte: start, $lt: end } }).lean(),
    IncomeSource.find({ userId }).lean(),
    Profile.findOne({ userId }).lean(),
    Budget.findOne({ userId, month }).lean(),
    SavingsGoal.find({ userId, status: "active" }).lean(),
  ]);

  const actualIncome = transactions.filter((item) => item.type === "income").reduce((sum, item) => sum + item.amount, 0);
  const actualSpent = transactions.filter((item) => item.type === "expense").reduce((sum, item) => sum + item.amount, 0);
  const declaredIncome = sources.reduce((sum, source) => sum + monthlyIncomeAmount(source.amount, source.frequency), 0);
  const expectedIncome = Math.max(declaredIncome, actualIncome);

  const estimates = new Map<string, number>();
  (profile?.estimates ?? []).forEach((item) => {
    if (typeof item.category === "string" && typeof item.amount === "number") {
      estimates.set(item.category, item.amount);
    }
  });
  const categoryActual = new Map<string, number>();
  transactions.filter((item) => item.type === "expense" && typeof item.category === "string").forEach((item) => {
    const category = item.category as string;
    categoryActual.set(category, (categoryActual.get(category) ?? 0) + item.amount);
  });
  const categoryExpected = new Map<string, number>();
  new Set([...estimates.keys(), ...categoryActual.keys()]).forEach((category) => {
    categoryExpected.set(category, Math.max(categoryActual.get(category) ?? 0, estimates.get(category) ?? 0));
  });
  const plannedGoalContributions = goals.reduce((sum, goal) => sum + (goal.monthlyContribution ?? 0), 0);
  const safeToSpend = expectedIncome - [...categoryExpected.values()].reduce((sum, value) => sum + value, 0) - plannedGoalContributions;

  const categoryBudget = new Map<string, number>();
  (budget?.categories ?? []).forEach((item) => {
    if (typeof item.category === "string" && typeof item.limit === "number") {
      categoryBudget.set(item.category, item.limit);
    }
  });
  const categoryRows = [...new Set([...categoryActual.keys(), ...categoryBudget.keys()])].map((category) => ({
    category,
    spent: categoryActual.get(category) ?? 0,
    limit: categoryBudget.get(category) ?? 0,
    remaining: (categoryBudget.get(category) ?? 0) - (categoryActual.get(category) ?? 0),
  }));

  return {
    month,
    safeToSpend: { value: safeToSpend, source: "calculated" as const },
    estimated: estimates.size > 0,
    income: { value: expectedIncome, source: actualIncome > declaredIncome ? "actual" as const : "estimated" as const },
    expenses: { value: actualSpent, source: "actual" as const },
    balanceSoFar: { value: actualIncome - actualSpent, source: "calculated" as const },
    categoryExpected: [...categoryExpected.entries()].map(([category, value]) => ({ category, value, source: categoryActual.has(category) ? "actual" : "estimated" })),
    categories: categoryRows,
    goals,
    latestTransactions: transactions.slice().sort((a, b) => b.date.getTime() - a.date.getTime()).slice(0, 5),
  };
}
