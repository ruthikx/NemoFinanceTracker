import cron from "node-cron";
import { Budget, NotificationLog, User } from "../models";
import { getDashboard } from "./finance";

export type NotificationType = "budget" | "goals" | "spendLimit" | "monthlySummary";

type ExpoPushTicket = {
  status: "ok" | "error";
  details?: { error?: string };
};

export function formatINR(value: number) {
  const abs = Math.abs(Math.round(value)).toLocaleString("en-IN");
  return value < 0 ? `-₹${abs}` : `₹${abs}`;
}

export function isValidExpoPushToken(token: string) {
  return /^(Expo|Exponent)PushToken\[[^\]]+\]$/.test(token);
}

export function evaluateBudgetAlerts(params: {
  month: string;
  categories: Array<{ category: string; spent: number; limit: number }>;
  totalSpent: number;
  totalLimit: number;
}) {
  const alerts: Array<{ dedupeSuffix: string; title: string; body: string }> = [];

  for (const row of params.categories) {
    if (row.limit <= 0) continue;
    const pct = Math.round((row.spent / row.limit) * 100);
    if (row.spent >= row.limit) {
      alerts.push({
        dedupeSuffix: `cat:${row.category}:100`,
        title: `Budget exceeded: ${row.category}`,
        body: `You've spent ${formatINR(row.spent)} of your ${formatINR(row.limit)} ${row.category} budget.`,
      });
    } else if (row.spent >= row.limit * 0.8) {
      alerts.push({
        dedupeSuffix: `cat:${row.category}:80`,
        title: `Nearing ${row.category} budget`,
        body: `You've used ${pct}% (${formatINR(row.spent)} of ${formatINR(row.limit)}) of your ${row.category} budget.`,
      });
    }
  }

  if (params.totalLimit > 0) {
    const pct = Math.round((params.totalSpent / params.totalLimit) * 100);
    if (params.totalSpent >= params.totalLimit) {
      alerts.push({
        dedupeSuffix: "total:100",
        title: "Monthly budget exceeded",
        body: `You've spent ${formatINR(params.totalSpent)} of your ${formatINR(params.totalLimit)} monthly limit.`,
      });
    } else if (params.totalSpent >= params.totalLimit * 0.8) {
      alerts.push({
        dedupeSuffix: "total:80",
        title: "Nearing monthly budget",
        body: `You've used ${pct}% (${formatINR(params.totalSpent)} of ${formatINR(params.totalLimit)}) of your monthly budget.`,
      });
    }
  }

  return alerts;
}

export function evaluateGoalAlerts(params: {
  goalId: string;
  title: string;
  savedAmount: number;
  targetAmount: number;
  status?: string;
}) {
  if (params.targetAmount <= 0) return [];

  if (params.status === "completed" || params.savedAmount >= params.targetAmount) {
    return [
      {
        dedupeSuffix: `${params.goalId}:100`,
        title: `Goal reached: ${params.title}`,
        body: `Congrats! You hit your ${formatINR(params.targetAmount)} savings target.`,
      },
    ];
  }

  if (params.savedAmount >= params.targetAmount * 0.5) {
    return [
      {
        dedupeSuffix: `${params.goalId}:50`,
        title: `Halfway to ${params.title}!`,
        body: `You've saved ${formatINR(params.savedAmount)} toward your ${formatINR(params.targetAmount)} goal.`,
      },
    ];
  }

  return [];
}

export function evaluateSafeToSpendReminder(params: {
  month: string;
  safeToSpend: number;
  expectedIncome: number;
  expenses: number;
}) {
  if (params.safeToSpend < 0) {
    return {
      title: "Safe-to-spend alert",
      body: `Your planned spending exceeds expected income by ${formatINR(Math.abs(params.safeToSpend))} for ${params.month}.`,
    };
  }

  if (params.expectedIncome > 0 && params.expenses > 0 && params.safeToSpend <= params.expectedIncome * 0.15) {
    return {
      title: "Safe-to-spend check-in",
      body: `You have ${formatINR(params.safeToSpend)} safe to spend remaining for ${params.month}.`,
    };
  }

  return null;
}

export function evaluateMonthlySummary(params: {
  month: string;
  income: number;
  expenses: number;
  balanceSoFar: number;
}) {
  if (params.income <= 0 && params.expenses <= 0) return null;

  const [year, monthNum] = params.month.split("-").map(Number);
  const label = new Date(Date.UTC(year, monthNum - 1, 1)).toLocaleString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

  return {
    title: `Your ${label} summary`,
    body: `Income: ${formatINR(params.income)} • Expenses: ${formatINR(params.expenses)} • Net: ${formatINR(params.balanceSoFar)}.`,
  };
}

export async function sendExpoPush(
  tokens: string[],
  payload: { title: string; body: string; data?: Record<string, unknown> },
) {
  const validTokens = [...new Set(tokens)].filter(isValidExpoPushToken);
  if (!validTokens.length) return { sentCount: 0, invalidTokens: [] as string[] };

  let sentCount = 0;
  const invalidTokens: string[] = [];

  for (let i = 0; i < validTokens.length; i += 100) {
    const batch = validTokens.slice(i, i + 100);
    const messages = batch.map((to) => ({
      to,
      sound: "default",
      channelId: "default",
      title: payload.title,
      body: payload.body,
      data: payload.data,
    }));

    const response = await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Accept-encoding": "gzip, deflate",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(messages),
    });

    if (!response.ok) {
      throw new Error(`Expo push API responded with ${response.status}`);
    }

    const result = (await response.json()) as { data?: ExpoPushTicket[] };
    const tickets = Array.isArray(result.data) ? result.data : [];

    batch.forEach((token, idx) => {
      const ticket = tickets[idx];
      if (!ticket || ticket.status === "ok") {
        sentCount += 1;
      } else if (ticket.details?.error === "DeviceNotRegistered") {
        invalidTokens.push(token);
      }
    });
  }

  return { sentCount, invalidTokens };
}

export async function dispatchUserNotification(params: {
  userId: string;
  type: NotificationType;
  dedupeKey: string;
  title: string;
  body: string;
  route: string;
}) {
  const user = await User.findById(params.userId).select("notificationPrefs pushTokens").lean();
  if (!user) return false;
  if (user.notificationPrefs?.[params.type] === false) return false;

  const pushTokens = (user.pushTokens ?? []).filter((t): t is string => typeof t === "string");
  if (!pushTokens.length) return false;

  const existing = await NotificationLog.findOne({ dedupeKey: params.dedupeKey }).select("_id").lean();
  if (existing) return false;

  const { sentCount, invalidTokens } = await sendExpoPush(pushTokens, {
    title: params.title,
    body: params.body,
    data: { route: params.route, type: params.type },
  });

  if (invalidTokens.length) {
    await User.updateOne({ _id: params.userId }, { $pull: { pushTokens: { $in: invalidTokens } } });
  }

  if (sentCount <= 0) return false;

  try {
    await NotificationLog.create({
      userId: params.userId,
      type: params.type,
      dedupeKey: params.dedupeKey,
      title: params.title,
      body: params.body,
      route: params.route,
      sentAt: new Date(),
    });
  } catch (error) {
    const code = (error as { code?: number })?.code;
    if (code !== 11000) throw error;
    return false;
  }

  return true;
}

export async function checkBudgetNotifications(userId: string, month: string) {
  const [dashboard, budget] = await Promise.all([
    getDashboard(userId, month),
    Budget.findOne({ userId, month }).select("totalLimit").lean(),
  ]);

  const alerts = evaluateBudgetAlerts({
    month,
    categories: dashboard.categories,
    totalSpent: dashboard.expenses.value,
    totalLimit: budget?.totalLimit ?? 0,
  });

  for (const alert of alerts) {
    await dispatchUserNotification({
      userId,
      type: "budget",
      dedupeKey: `budget:${userId}:${month}:${alert.dedupeSuffix}`,
      title: alert.title,
      body: alert.body,
      route: "/(tabs)/plan",
    });
  }
}

export async function checkGoalNotifications(
  userId: string,
  goal: { _id: unknown; title: string; savedAmount: number; targetAmount: number; status?: string },
) {
  const alerts = evaluateGoalAlerts({
    goalId: String(goal._id),
    title: goal.title,
    savedAmount: goal.savedAmount,
    targetAmount: goal.targetAmount,
    status: goal.status,
  });

  for (const alert of alerts) {
    await dispatchUserNotification({
      userId,
      type: "goals",
      dedupeKey: `goal:${userId}:${alert.dedupeSuffix}`,
      title: alert.title,
      body: alert.body,
      route: "/(tabs)/plan",
    });
  }
}

function toMonthString(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

function toDateString(date: Date) {
  const month = toMonthString(date);
  const day = String(date.getDate()).padStart(2, "0");
  return `${month}-${day}`;
}

export async function runScheduledNotifications(now = new Date()) {
  const hour = now.getHours();
  const isFirstOfMonth = now.getDate() === 1;
  const currentMonth = toMonthString(now);
  const today = toDateString(now);
  const prevMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const previousMonth = toMonthString(prevMonthDate);

  const users = await User.find({ pushTokens: { $exists: true, $ne: [] } })
    .select("_id notificationPrefs")
    .lean();

  for (const user of users) {
    const userId = String(user._id);
    const reminderHour = user.notificationPrefs?.reminderHour ?? 18;
    if (reminderHour !== hour) continue;

    if (user.notificationPrefs?.spendLimit !== false) {
      try {
        const dashboard = await getDashboard(userId, currentMonth);
        const reminder = evaluateSafeToSpendReminder({
          month: currentMonth,
          safeToSpend: dashboard.safeToSpend.value,
          expectedIncome: dashboard.income.value,
          expenses: dashboard.expenses.value,
        });
        if (reminder) {
          await dispatchUserNotification({
            userId,
            type: "spendLimit",
            dedupeKey: `spendLimit:${userId}:${today}`,
            title: reminder.title,
            body: reminder.body,
            route: "/(tabs)",
          });
        }
      } catch (error) {
        console.error(`Safe-to-spend notification failed for user ${userId}`, error);
      }
    }

    if (isFirstOfMonth && user.notificationPrefs?.monthlySummary !== false) {
      try {
        const prevDashboard = await getDashboard(userId, previousMonth);
        const summary = evaluateMonthlySummary({
          month: previousMonth,
          income: prevDashboard.income.value,
          expenses: prevDashboard.expenses.value,
          balanceSoFar: prevDashboard.balanceSoFar.value,
        });
        if (summary) {
          await dispatchUserNotification({
            userId,
            type: "monthlySummary",
            dedupeKey: `monthlySummary:${userId}:${previousMonth}`,
            title: summary.title,
            body: summary.body,
            route: "/(tabs)",
          });
        }
      } catch (error) {
        console.error(`Monthly summary notification failed for user ${userId}`, error);
      }
    }
  }
}

export function startNotificationScheduler() {
  return cron.schedule("0 * * * *", () => {
    void runScheduledNotifications().catch((error) => {
      console.error("Notification scheduler run failed", error);
    });
  });
}
