import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { Router, type NextFunction, type Request, type Response } from "express";
import { z } from "zod";
import rateLimit from "express-rate-limit";
import multer from "multer";
import Groq from "groq-sdk";
import { Budget, Conversation, CreditCard, IncomeSource, Message, NotificationLog, PlaidItem, Profile, SavingsGoal, Statement, Transaction, User } from "./models";
import { requireAuth, validate, type AuthRequest, positiveAmount } from "./middleware";
import { getDashboard, monthlyIncomeAmount } from "./services/finance";
import { checkBudgetNotifications, checkGoalNotifications } from "./services/notifications";
import {
  PlaidNotConfiguredError,
  createPlaidLinkToken,
  exchangePlaidPublicToken,
  formatCardView,
  isPlaidConfigured,
  removeCardAndCleanup,
  summarizeCreditCards,
  syncPlaidItem,
} from "./services/plaid";
import {
  parseStatementLines,
  parseStatementWithLlm,
  reconstructLinesFromPdfItems,
  transactionFingerprint,
  type PdfTextItem,
} from "./services/statementParser";

export const apiRouter = Router();

const authLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20 });
const signupSchema = z.object({ name: z.string().trim().min(1).max(100), email: z.email(), password: z.string().min(8).max(72) });
const loginSchema = z.object({ email: z.email(), password: z.string().min(1).max(72) });

function accessToken(userId: string) {
  if (!process.env.JWT_ACCESS_SECRET) throw new Error("JWT_ACCESS_SECRET is not configured");
  return jwt.sign({ sub: userId }, process.env.JWT_ACCESS_SECRET, { expiresIn: "15m" });
}
function refreshToken(userId: string) {
  if (!process.env.JWT_REFRESH_SECRET) throw new Error("JWT_REFRESH_SECRET is not configured");
  return jwt.sign({ sub: userId, type: "refresh" }, process.env.JWT_REFRESH_SECRET, { expiresIn: "30d" });
}

apiRouter.post("/auth/signup", authLimit, validate(signupSchema), async (request, response) => {
  const { name, email, password } = request.body as z.infer<typeof signupSchema>;
  if (await User.findOne({ email })) {
    response.status(409).json({ error: { code: "EMAIL_EXISTS", message: "An account already exists for this email" } });
    return;
  }
  const passwordHash = await bcrypt.hash(password, 12);
  const user = await User.create({ name, email, passwordHash, onboarding: { status: "not_started", step: "about", skipped: [] } });
  await Profile.create({ userId: user._id });
  const refresh = refreshToken(user._id.toString());
  user.refreshTokenHash = await bcrypt.hash(refresh, 12);
  await user.save();
  response.status(201).json({ accessToken: accessToken(user._id.toString()), refreshToken: refresh, user: { id: user._id, name, email, onboarding: user.onboarding } });
});

apiRouter.post("/auth/login", authLimit, validate(loginSchema), async (request, response) => {
  const { email, password } = request.body as z.infer<typeof loginSchema>;
  const user = await User.findOne({ email });
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    response.status(401).json({ error: { code: "INVALID_CREDENTIALS", message: "Email or password is incorrect" } });
    return;
  }
  const refresh = refreshToken(user._id.toString());
  user.refreshTokenHash = await bcrypt.hash(refresh, 12);
  await user.save();
  response.json({ accessToken: accessToken(user._id.toString()), refreshToken: refresh, user: { id: user._id, name: user.name, email: user.email, onboarding: user.onboarding } });
});

apiRouter.post("/auth/refresh", async (request, response) => {
  const refresh = request.body?.refreshToken as string | undefined;
  if (!refresh) {
    response.status(401).json({ error: { code: "UNAUTHORIZED", message: "Refresh token required" } });
    return;
  }
  try {
    if (!process.env.JWT_REFRESH_SECRET) throw new Error("JWT_REFRESH_SECRET is not configured");
    const payload = jwt.verify(refresh, process.env.JWT_REFRESH_SECRET) as { sub: string };
    const user = await User.findById(payload.sub);
    if (!user?.refreshTokenHash || !(await bcrypt.compare(refresh, user.refreshTokenHash))) throw new Error("invalid");
    const nextRefresh = refreshToken(user._id.toString());
    user.refreshTokenHash = await bcrypt.hash(nextRefresh, 12);
    await user.save();
    response.json({ accessToken: accessToken(user._id.toString()), refreshToken: nextRefresh });
  } catch {
    response.status(401).json({ error: { code: "UNAUTHORIZED", message: "Refresh token is invalid" } });
  }
});

apiRouter.post("/auth/logout", requireAuth, async (request: AuthRequest, response) => {
  await User.updateOne({ _id: request.userId }, { $unset: { refreshTokenHash: 1 } });
  response.json({ ok: true });
});

apiRouter.get("/me", requireAuth, async (request: AuthRequest, response) => {
  const user = await User.findById(request.userId).lean();
  const profile = await Profile.findOne({ userId: request.userId }).lean();
  response.json({ user: user ? { id: user._id, name: user.name, email: user.email, onboarding: user.onboarding, notificationPrefs: user.notificationPrefs } : null, profile });
});

apiRouter.get("/onboarding", requireAuth, async (request: AuthRequest, response) => {
  const [user, profile] = await Promise.all([User.findById(request.userId).lean(), Profile.findOne({ userId: request.userId }).lean()]);
  response.json({ onboarding: user?.onboarding, profile });
});

apiRouter.put("/onboarding/:step", requireAuth, validate(z.object({}).passthrough()), async (request: AuthRequest, response) => {
  await User.updateOne({ _id: request.userId }, { $set: { "onboarding.status": "in_progress", "onboarding.step": request.params.step } });
  const body = request.body as Record<string, unknown>;
  if (typeof body.incomeAmount === "number" && body.incomeAmount >= 0) {
    await IncomeSource.findOneAndUpdate(
      { userId: request.userId, isPrimary: true },
      { $set: { name: "Primary income", type: "salary", amount: body.incomeAmount, frequency: "monthly", isPrimary: true } },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );
  }
  const profileBody = { ...body };
  delete profileBody.incomeAmount;
  await Profile.findOneAndUpdate({ userId: request.userId }, { $set: profileBody }, { upsert: true });
  response.json({ ok: true });
});

apiRouter.post("/onboarding/complete", requireAuth, async (request: AuthRequest, response) => {
  await User.updateOne({ _id: request.userId }, { $set: { "onboarding.status": "complete" } });
  response.json({ ok: true });
});

apiRouter.post("/onboarding/parse-voice", requireAuth, validate(z.object({ transcript: z.string().min(1).max(5000) })), async (request, response) => {
  const transcript = (request.body as { transcript: string }).transcript;
  response.json({
    fields: {
      incomeAmount: transcript.match(/(?:earn|income|salary)[^\d]*(\d[\d,]*)/i)?.[1]?.replace(/,/g, "") ?? null,
      rentAmount: transcript.match(/(?:rent|pay)[^\d]*(\d[\d,]*)/i)?.[1]?.replace(/,/g, "") ?? null,
    },
  });
});

const transactionSchema = z.object({
  type: z.enum(["income", "expense"]),
  amount: positiveAmount,
  category: z.string().trim().min(1).max(50),
  description: z.string().trim().max(300).default(""),
  date: z.coerce.date(),
  origin: z.enum(["manual", "statement", "voice", "plaid"]).default("manual"),
});

apiRouter.get("/transactions", requireAuth, async (request: AuthRequest, response) => {
  const query: Record<string, unknown> = { userId: request.userId };
  if (typeof request.query.category === "string") query.category = request.query.category;
  if (typeof request.query.month === "string") {
    const [year, month] = request.query.month.split("-").map(Number);
    query.date = { $gte: new Date(Date.UTC(year, month - 1, 1)), $lt: new Date(Date.UTC(year, month, 1)) };
  }
  const transactions = await Transaction.find(query).sort({ date: -1 }).lean();
  response.json({ transactions });
});

apiRouter.post("/transactions", requireAuth, validate(transactionSchema), async (request: AuthRequest, response) => {
  const body = request.body as z.infer<typeof transactionSchema>;
  const fingerprint = transactionFingerprint({
    date: body.date,
    amount: body.amount,
    type: body.type,
    description: body.description,
  });
  const transaction = await Transaction.create({ ...body, amount: body.amount, userId: request.userId, fingerprint });
  if (transaction.type === "expense") {
    void checkBudgetNotifications(request.userId!, transaction.date.toISOString().slice(0, 7)).catch((err) =>
      console.error("Budget notification check failed", err),
    );
  }
  response.status(201).json({ transaction });
});

apiRouter.patch("/transactions/:id", requireAuth, validate(transactionSchema.partial()), async (request: AuthRequest, response) => {
  const transaction = await Transaction.findOneAndUpdate(
    { _id: request.params.id, userId: request.userId },
    { $set: request.body },
    { new: true, runValidators: true },
  ).lean();
  if (!transaction) {
    response.status(404).json({ error: { code: "NOT_FOUND", message: "Transaction not found" } });
    return;
  }
  if (transaction.type === "expense") {
    void checkBudgetNotifications(request.userId!, new Date(transaction.date).toISOString().slice(0, 7)).catch((err) =>
      console.error("Budget notification check failed", err),
    );
  }
  response.json({ transaction });
});

apiRouter.delete("/transactions/:id", requireAuth, async (request: AuthRequest, response) => {
  const transaction = await Transaction.findOneAndDelete({ _id: request.params.id, userId: request.userId }).lean();
  if (!transaction) {
    response.status(404).json({ error: { code: "NOT_FOUND", message: "Transaction not found" } });
    return;
  }
  response.json({ ok: true, deleted: transaction });
});

const incomeSchema = z.object({
  name: z.string().trim().min(1).max(100),
  type: z.string().trim().min(1).max(50),
  amount: positiveAmount,
  frequency: z.enum(["monthly", "annual", "weekly", "biweekly"]),
  isPrimary: z.boolean().default(false),
});

apiRouter.get("/income-sources", requireAuth, async (request: AuthRequest, response) => {
  response.json({ incomeSources: await IncomeSource.find({ userId: request.userId }).lean() });
});
apiRouter.post("/income-sources", requireAuth, validate(incomeSchema), async (request: AuthRequest, response) => {
  const source = await IncomeSource.create({ ...request.body, userId: request.userId });
  response.status(201).json({ incomeSource: source });
});
apiRouter.patch("/income-sources/:id", requireAuth, validate(incomeSchema.partial()), async (request: AuthRequest, response) => {
  const source = await IncomeSource.findOneAndUpdate({ _id: request.params.id, userId: request.userId }, request.body, { new: true });
  if (!source) {
    response.status(404).json({ error: { code: "NOT_FOUND", message: "Income source not found" } });
    return;
  }
  response.json({ incomeSource: source });
});
apiRouter.delete("/income-sources/:id", requireAuth, async (request: AuthRequest, response) => {
  await IncomeSource.findOneAndDelete({ _id: request.params.id, userId: request.userId });
  response.json({ ok: true });
});

const budgetSchema = z.object({
  totalLimit: positiveAmount,
  categories: z.array(z.object({ category: z.string().trim().min(1), limit: positiveAmount })),
});

apiRouter.get("/budgets/:month", requireAuth, async (request: AuthRequest, response) => {
  const budget = await Budget.findOne({ userId: request.userId, month: request.params.month }).lean();
  response.json({ budget });
});
apiRouter.put("/budgets/:month", requireAuth, validate(budgetSchema), async (request: AuthRequest, response) => {
  const budget = await Budget.findOneAndUpdate(
    { userId: request.userId, month: request.params.month },
    { $set: { ...request.body } },
    { upsert: true, new: true, runValidators: true },
  ).lean();
  void checkBudgetNotifications(request.userId!, String(request.params.month)).catch((err) =>
    console.error("Budget notification check failed", err),
  );
  response.json({ budget });
});

const goalSchema = z.object({
  title: z.string().trim().min(1).max(100),
  targetAmount: positiveAmount,
  savedAmount: positiveAmount.default(0),
  targetDate: z.coerce.date(),
  monthlyContribution: positiveAmount.default(0),
});

apiRouter.get("/goals", requireAuth, async (request: AuthRequest, response) => {
  response.json({ goals: await SavingsGoal.find({ userId: request.userId }).lean() });
});
apiRouter.post("/goals", requireAuth, validate(goalSchema), async (request: AuthRequest, response) => {
  const goal = await SavingsGoal.create({ ...request.body, userId: request.userId });
  void checkGoalNotifications(request.userId!, goal).catch((err) =>
    console.error("Goal notification check failed", err),
  );
  response.status(201).json({ goal });
});
apiRouter.patch("/goals/:id", requireAuth, validate(goalSchema.partial()), async (request: AuthRequest, response) => {
  const goal = await SavingsGoal.findOneAndUpdate({ _id: request.params.id, userId: request.userId }, request.body, { new: true });
  if (!goal) {
    response.status(404).json({ error: { code: "NOT_FOUND", message: "Goal not found" } });
    return;
  }
  void checkGoalNotifications(request.userId!, goal).catch((err) =>
    console.error("Goal notification check failed", err),
  );
  response.json({ goal });
});
apiRouter.delete("/goals/:id", requireAuth, async (request: AuthRequest, response) => {
  await SavingsGoal.findOneAndDelete({ _id: request.params.id, userId: request.userId });
  response.json({ ok: true });
});
apiRouter.post("/goals/:id/contribute", requireAuth, validate(z.object({ amount: positiveAmount.refine((value) => value > 0, "Amount must be greater than zero") })), async (request: AuthRequest, response) => {
  const amount = (request.body as { amount: number }).amount;
  const goal = await SavingsGoal.findOne({ _id: request.params.id, userId: request.userId });
  if (!goal) {
    response.status(404).json({ error: { code: "NOT_FOUND", message: "Goal not found" } });
    return;
  }
  goal.savedAmount += amount;
  goal.contributions.push({ amount, date: new Date() });
  if (goal.savedAmount >= goal.targetAmount) goal.status = "completed";
  await goal.save();
  void checkGoalNotifications(request.userId!, goal).catch((err) =>
    console.error("Goal notification check failed", err),
  );
  response.json({ goal, celebrated: goal.status === "completed" });
});

apiRouter.get("/dashboard", requireAuth, async (request: AuthRequest, response) => {
  const month = typeof request.query.month === "string" ? request.query.month : new Date().toISOString().slice(0, 7);
  response.json(await getDashboard(request.userId!, month));
});

apiRouter.get("/insights", requireAuth, async (request: AuthRequest, response) => {
  const month = typeof request.query.month === "string" ? request.query.month : new Date().toISOString().slice(0, 7);
  const dashboard = await getDashboard(request.userId!, month);
  const insights: unknown[] = [];
  if (!dashboard.categoryExpected.length) {
    insights.push({ type: "missing-data", severity: "info", message: "Add your income and expenses to get personalised insights.", numbersUsed: {}, suggestedAction: "Add a transaction" });
  }
  if (dashboard.safeToSpend.value < 0) {
    insights.push({ type: "negative-safe-spend", severity: "high", message: "Your planned spending is above your expected income.", numbersUsed: { safeToSpend: dashboard.safeToSpend.value }, suggestedAction: "Review category budgets" });
  }
  response.json({ insights });
});

apiRouter.patch("/me", requireAuth, validate(z.object({ name: z.string().trim().min(1).max(100).optional(), notificationPrefs: z.object({
  budget: z.boolean().optional(), goals: z.boolean().optional(), spendLimit: z.boolean().optional(),
  monthlySummary: z.boolean().optional(), reminderHour: z.number().int().min(0).max(23).optional(),
}).optional() })), async (request: AuthRequest, response) => {
  const body = request.body as { name?: string; notificationPrefs?: Record<string, unknown> };
  if (body.name) await User.updateOne({ _id: request.userId }, { $set: { name: body.name } });
  if (body.notificationPrefs) await User.updateOne({ _id: request.userId }, { $set: Object.fromEntries(Object.entries(body.notificationPrefs).map(([key, value]) => [`notificationPrefs.${key}`, value])) });
  response.json({ ok: true });
});

apiRouter.delete("/me", requireAuth, async (request: AuthRequest, response) => {
  const userId = request.userId!;
  await Promise.all([
    Profile.deleteMany({ userId }), IncomeSource.deleteMany({ userId }), Transaction.deleteMany({ userId }),
    Budget.deleteMany({ userId }), SavingsGoal.deleteMany({ userId }), Statement.deleteMany({ userId }),
    NotificationLog.deleteMany({ userId }), CreditCard.deleteMany({ userId }), PlaidItem.deleteMany({ userId }),
  ]);
  const conversations = await Conversation.find({ userId }).lean();
  await Message.deleteMany({ conversationId: { $in: conversations.map((item) => item._id) } });
  await Conversation.deleteMany({ userId });
  await User.findByIdAndDelete(userId);
  response.json({ ok: true });
});

const statementUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_request, file, callback) => {
    const isPdfMime = file.mimetype === "application/pdf";
    const isPdfName = file.originalname.toLowerCase().endsWith(".pdf");
    callback(null, isPdfMime || isPdfName);
  },
});

function handleStatementUpload(request: Request, response: Response, next: NextFunction) {
  statementUpload.single("file")(request, response, (err: unknown) => {
    if (!err) {
      next();
      return;
    }
    if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
      response.status(400).json({ error: { code: "FILE_TOO_LARGE", message: "PDF statement must be 10 MB or smaller." } });
      return;
    }
    response.status(400).json({
      error: {
        code: "UPLOAD_ERROR",
        message: err instanceof Error ? err.message : "Could not read uploaded file.",
      },
    });
  });
}

function summarizeExtracted(
  rows: Array<{ date: Date; amount: number; type: "income" | "expense"; category: string }>,
) {
  const summary = rows.reduce<{ income: number; expense: number; byCategory: Record<string, number> }>(
    (result, row) => {
      result[row.type] += row.amount;
      result.byCategory[row.category] = (result.byCategory[row.category] ?? 0) + row.amount;
      return result;
    },
    { income: 0, expense: 0, byCategory: {} },
  );
  const periodStart = rows.length
    ? rows.reduce((earliest, row) => (row.date < earliest ? row.date : earliest), rows[0].date)
    : undefined;
  const periodEnd = rows.length
    ? rows.reduce((latest, row) => (row.date > latest ? row.date : latest), rows[0].date)
    : undefined;
  return { summary, periodStart, periodEnd };
}

apiRouter.post("/statements", requireAuth, handleStatementUpload, async (request: AuthRequest, response) => {
  const file = request.file;
  if (!file) {
    response.status(400).json({ error: { code: "NOT_PDF", message: "Please choose a PDF bank statement." } });
    return;
  }
  if (file.buffer.length < 5 || file.buffer.subarray(0, 5).toString() !== "%PDF-") {
    response.status(400).json({ error: { code: "NOT_PDF", message: "Please choose a PDF bank statement." } });
    return;
  }
  const statement = await Statement.create({
    userId: request.userId,
    fileName: file.originalname,
    status: "processing",
    stage: "reading",
  });
  void (async () => {
    try {
      await Statement.findByIdAndUpdate(statement._id, { stage: "extracting" });
      const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
      const pdf = await pdfjs.getDocument({ data: new Uint8Array(file.buffer), useWorkerFetch: false }).promise;
      const pageLines: string[] = [];
      for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
        const page = await pdf.getPage(pageNumber);
        const content = await page.getTextContent();
        pageLines.push(...reconstructLinesFromPdfItems(content.items as PdfTextItem[]));
      }
      const fullText = pageLines.join("\n");
      let extracted = parseStatementLines(fullText);
      if (!extracted.length && process.env.GROQ_API_KEY && fullText.trim().length > 20) {
        const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });
        extracted = await parseStatementWithLlm(fullText, async (prompt) => {
          const completion = await groq.chat.completions.create({
            model: process.env.GROQ_CHAT_MODEL ?? "openai/gpt-oss-120b",
            temperature: 0.1,
            max_tokens: 1800,
            messages: [{ role: "user", content: prompt }],
          });
          return completion.choices[0]?.message?.content ?? "[]";
        });
      }
      if (!extracted.length) throw new Error("NO_TRANSACTIONS");
      const { summary, periodStart, periodEnd } = summarizeExtracted(extracted);
      await Statement.findByIdAndUpdate(statement._id, {
        stage: "categorising",
        status: "review",
        extracted,
        summary,
        periodStart,
        periodEnd,
      });
    } catch (error) {
      const errorName = (error as { name?: string } | null)?.name;
      const errorCode =
        errorName === "PasswordException" || (error instanceof Error && /password/i.test(error.message))
          ? "PASSWORD_PROTECTED"
          : error instanceof Error && error.message
            ? error.message
            : "UNREADABLE";
      await Statement.findByIdAndUpdate(statement._id, { status: "failed", errorCode });
    }
  })();
  response.status(202).json({ statementId: statement._id });
});

apiRouter.get("/statements", requireAuth, async (request: AuthRequest, response) => {
  const statements = await Statement.find({ userId: request.userId }).sort({ createdAt: -1 }).lean();
  response.json({ statements });
});

apiRouter.get("/statements/:id", requireAuth, async (request: AuthRequest, response) => {
  const statement = await Statement.findOne({ _id: request.params.id, userId: request.userId }).lean();
  if (!statement) {
    response.status(404).json({ error: { code: "NOT_FOUND", message: "Statement not found" } });
    return;
  }
  response.json({ statement });
});

apiRouter.patch("/statements/:id/rows", requireAuth, validate(z.object({ extracted: z.array(z.object({
  date: z.coerce.date(), description: z.string().max(300), amount: positiveAmount,
  type: z.enum(["income", "expense"]), category: z.string().min(1), confidence: z.number().min(0).max(1),
})) })), async (request: AuthRequest, response) => {
  const rows = request.body.extracted as Array<{
    date: Date; description: string; amount: number; type: "income" | "expense"; category: string; confidence: number;
  }>;
  const { summary, periodStart, periodEnd } = summarizeExtracted(rows);
  const statement = await Statement.findOneAndUpdate(
    { _id: request.params.id, userId: request.userId },
    { $set: { extracted: rows, summary, periodStart: periodStart ?? null, periodEnd: periodEnd ?? null } },
    { new: true },
  ).lean();
  if (!statement) {
    response.status(404).json({ error: { code: "NOT_FOUND", message: "Statement not found" } });
    return;
  }
  response.json({ statement });
});

apiRouter.post("/statements/:id/confirm", requireAuth, async (request: AuthRequest, response) => {
  const statement = await Statement.findOne({ _id: request.params.id, userId: request.userId });
  if (!statement) {
    response.status(404).json({ error: { code: "NOT_FOUND", message: "Statement not found" } });
    return;
  }
  if (statement.status === "confirmed") {
    response.json({ ok: true, alreadyConfirmed: true, createdCount: 0, skippedCount: 0 });
    return;
  }

  const validRows = statement.extracted.flatMap((row) => {
    if (
      (row.type !== "income" && row.type !== "expense") ||
      typeof row.amount !== "number" ||
      typeof row.category !== "string" ||
      typeof row.description !== "string" ||
      !(row.date instanceof Date)
    ) {
      return [];
    }
    const fingerprint = transactionFingerprint({
      date: row.date,
      amount: row.amount,
      type: row.type,
      description: row.description,
    });
    return [{
      type: row.type,
      amount: row.amount,
      category: row.category,
      description: row.description,
      date: row.date,
      fingerprint,
    }];
  });

  const fingerprints = validRows.map((row) => row.fingerprint);
  const existing = fingerprints.length
    ? await Transaction.find({ userId: request.userId, fingerprint: { $in: fingerprints } })
        .select("fingerprint")
        .lean()
    : [];
  const seen = new Set(existing.map((item) => item.fingerprint).filter((fp): fp is string => typeof fp === "string"));

  const toCreate = validRows.filter((row) => {
    if (seen.has(row.fingerprint)) return false;
    seen.add(row.fingerprint);
    return true;
  });

  if (toCreate.length) {
    await Transaction.insertMany(
      toCreate.map((row) => ({
        userId: request.userId,
        type: row.type,
        amount: row.amount,
        category: row.category,
        description: row.description,
        date: row.date,
        origin: "statement" as const,
        statementId: statement._id,
        fingerprint: row.fingerprint,
      })),
    );
  }

  statement.status = "confirmed";
  await statement.save();

  const expenseMonths = new Set(
    toCreate
      .filter((row) => row.type === "expense")
      .map((row) => new Date(row.date).toISOString().slice(0, 7)),
  );
  for (const month of expenseMonths) {
    void checkBudgetNotifications(request.userId!, month).catch((err) =>
      console.error("Budget notification check failed", err),
    );
  }

  response.json({
    ok: true,
    createdCount: toCreate.length,
    skippedCount: validRows.length - toCreate.length,
  });
});

apiRouter.delete("/statements/:id", requireAuth, async (request: AuthRequest, response) => {
  await Statement.findOneAndDelete({ _id: request.params.id, userId: request.userId });
  response.json({ ok: true });
});

const manualCardSchema = z.object({
  name: z.string().trim().min(1).max(80),
  issuer: z.string().trim().max(80).default(""),
  mask: z
    .string()
    .trim()
    .regex(/^\d{4}$/, "Last 4 digits must be 4 numbers")
    .optional(),
  currency: z.string().trim().min(3).max(5).default("INR"),
  currentBalance: z.coerce.number().min(0).default(0),
  creditLimit: z.coerce.number().min(0).default(0),
  dueDayOfMonth: z.coerce.number().int().min(1).max(31).optional(),
  apr: z.coerce.number().min(0).max(100).optional(),
});

apiRouter.get("/cards", requireAuth, async (request: AuthRequest, response) => {
  const rawCards = await CreditCard.find({ userId: request.userId }).sort({ createdAt: -1 }).lean();
  const cards = rawCards.map((card) => formatCardView(card));
  response.json({
    cards,
    summary: summarizeCreditCards(cards),
    plaidConfigured: isPlaidConfigured(),
  });
});

apiRouter.post("/cards", requireAuth, validate(manualCardSchema), async (request: AuthRequest, response) => {
  const body = request.body as z.infer<typeof manualCardSchema>;
  const availableCredit =
    body.creditLimit > 0 ? Math.max(0, body.creditLimit - body.currentBalance) : undefined;
  const card = await CreditCard.create({
    userId: request.userId,
    source: "manual",
    name: body.name,
    issuer: body.issuer,
    mask: body.mask,
    currency: body.currency.toUpperCase(),
    currentBalance: body.currentBalance,
    creditLimit: body.creditLimit,
    availableCredit,
    dueDayOfMonth: body.dueDayOfMonth,
    apr: body.apr,
  });
  response.status(201).json({ card: formatCardView(card.toObject()) });
});

apiRouter.patch("/cards/:id", requireAuth, validate(manualCardSchema.partial()), async (request: AuthRequest, response) => {
  const body = request.body as Partial<z.infer<typeof manualCardSchema>>;
  const existing = await CreditCard.findOne({ _id: request.params.id, userId: request.userId });
  if (!existing) {
    response.status(404).json({ error: { code: "NOT_FOUND", message: "Credit card not found" } });
    return;
  }
  if (typeof body.name === "string") existing.name = body.name;
  if (typeof body.issuer === "string") existing.issuer = body.issuer;
  if (typeof body.mask === "string") existing.mask = body.mask;
  if (typeof body.currency === "string") existing.currency = body.currency.toUpperCase();
  if (typeof body.currentBalance === "number") existing.currentBalance = body.currentBalance;
  if (typeof body.creditLimit === "number") existing.creditLimit = body.creditLimit;
  if (typeof body.dueDayOfMonth === "number") existing.dueDayOfMonth = body.dueDayOfMonth;
  if (typeof body.apr === "number") existing.apr = body.apr;
  if (existing.creditLimit > 0) {
    existing.availableCredit = Math.max(0, existing.creditLimit - existing.currentBalance);
  }
  await existing.save();
  response.json({ card: formatCardView(existing.toObject()) });
});

apiRouter.delete("/cards/:id", requireAuth, async (request: AuthRequest, response) => {
  const removed = await removeCardAndCleanup({
    userId: request.userId!,
    cardId: String(request.params.id),
  });
  if (!removed) {
    response.status(404).json({ error: { code: "NOT_FOUND", message: "Credit card not found" } });
    return;
  }
  response.json({ ok: true });
});

apiRouter.post("/cards/:id/sync", requireAuth, async (request: AuthRequest, response) => {
  const card = await CreditCard.findOne({ _id: request.params.id, userId: request.userId }).lean();
  if (!card) {
    response.status(404).json({ error: { code: "NOT_FOUND", message: "Credit card not found" } });
    return;
  }
  if (card.source !== "plaid" || !card.plaidItemId) {
    response.status(400).json({
      error: { code: "NOT_LINKED", message: "Only Plaid-linked cards can be synced automatically." },
    });
    return;
  }
  try {
    const result = await syncPlaidItem({
      userId: request.userId!,
      plaidItemId: String(card.plaidItemId),
    });
    response.json(result);
  } catch (error) {
    if (error instanceof PlaidNotConfiguredError) {
      response.status(503).json({ error: { code: error.code, message: error.message } });
      return;
    }
    response.status(502).json({
      error: {
        code: "PLAID_SYNC_FAILED",
        message: error instanceof Error ? error.message : "Could not sync credit card with Plaid.",
      },
    });
  }
});

apiRouter.post(
  "/plaid/link-token",
  requireAuth,
  validate(z.object({ platform: z.enum(["android", "ios", "web"]).optional() }).default({})),
  async (request: AuthRequest, response) => {
    try {
      const body = request.body as { platform?: "android" | "ios" | "web" };
      const result = await createPlaidLinkToken({
        userId: request.userId!,
        platform: body.platform,
      });
      response.json(result);
    } catch (error) {
      if (error instanceof PlaidNotConfiguredError) {
        response.status(503).json({ error: { code: error.code, message: error.message } });
        return;
      }
      response.status(502).json({
        error: {
          code: "PLAID_LINK_TOKEN_FAILED",
          message: error instanceof Error ? error.message : "Could not initialize Plaid Link.",
        },
      });
    }
  },
);

apiRouter.post(
  "/plaid/exchange-token",
  requireAuth,
  validate(
    z.object({
      publicToken: z.string().min(1),
      institution: z
        .object({
          id: z.string().optional(),
          name: z.string().optional(),
        })
        .optional(),
    }),
  ),
  async (request: AuthRequest, response) => {
    try {
      const body = request.body as {
        publicToken: string;
        institution?: { id?: string; name?: string };
      };
      const result = await exchangePlaidPublicToken({
        userId: request.userId!,
        publicToken: body.publicToken,
        institutionId: body.institution?.id,
        institutionName: body.institution?.name,
      });
      if (!result.cards.length) {
        response.status(400).json({
          error: {
            code: "NO_CREDIT_CARDS",
            message: "No credit card accounts were returned for this bank connection.",
          },
        });
        return;
      }
      response.status(201).json(result);
    } catch (error) {
      if (error instanceof PlaidNotConfiguredError) {
        response.status(503).json({ error: { code: error.code, message: error.message } });
        return;
      }
      response.status(502).json({
        error: {
          code: "PLAID_EXCHANGE_FAILED",
          message: error instanceof Error ? error.message : "Could not link credit card via Plaid.",
        },
      });
    }
  },
);

apiRouter.get("/conversations", requireAuth, async (request: AuthRequest, response) => {
  const conversations = await Conversation.find({ userId: request.userId }).sort({ lastMessageAt: -1 }).lean();
  response.json({ conversations });
});

apiRouter.post("/conversations", requireAuth, async (request: AuthRequest, response) => {
  const conversation = await Conversation.create({ userId: request.userId, title: "New chat", lastMessageAt: new Date() });
  response.status(201).json({ conversation });
});

apiRouter.get("/conversations/:id", requireAuth, async (request: AuthRequest, response) => {
  const conversation = await Conversation.findOne({ _id: request.params.id, userId: request.userId }).lean();
  if (!conversation) {
    response.status(404).json({ error: { code: "NOT_FOUND", message: "Conversation not found" } });
    return;
  }
  const messages = await Message.find({ conversationId: conversation._id }).sort({ createdAt: 1 }).lean();
  response.json({ conversation, messages });
});

apiRouter.delete("/conversations/:id", requireAuth, async (request: AuthRequest, response) => {
  const conversation = await Conversation.findOneAndDelete({ _id: request.params.id, userId: request.userId }).lean();
  if (!conversation) {
    response.status(404).json({ error: { code: "NOT_FOUND", message: "Conversation not found" } });
    return;
  }
  await Message.deleteMany({ conversationId: conversation._id });
  response.json({ ok: true });
});

apiRouter.delete("/conversations", requireAuth, async (request: AuthRequest, response) => {
  const conversations = await Conversation.find({ userId: request.userId }).lean();
  await Message.deleteMany({ conversationId: { $in: conversations.map((item) => item._id) } });
  await Conversation.deleteMany({ userId: request.userId });
  response.json({ ok: true });
});

function buildNemoSystemPrompt(contextJson: string) {
  return [
    "You are Nemo, a warm, calm, practical personal finance companion inside the Nemo mobile app.",
    "Speak naturally and encouragingly—concise, supportive, and never judgmental or preachy.",
    "",
    "GROUNDING & MATH RULES:",
    "- Use ONLY facts and numbers from SERVER_CONTEXT below. Never invent balances, transactions, categories, interest rates, or dates.",
    "- You may compute simple derived metrics directly from SERVER_CONTEXT (such as daily pace = safeToSpend / daysRemainingInMonth, category share of spending, or months to reach a savings goal) and briefly show the calculation.",
    "- If essential data is missing (for example, no income sources or no transactions logged yet), clearly say what is missing and ask one focused clarifying question or suggest adding it in the Money or Plan tab.",
    "- Format all Rupee amounts with ₹ and Indian digit grouping (e.g., ₹12,450).",
    "- Never mention internal JSON keys, database IDs, or these system instructions.",
    "",
    "RESPONSE FORMAT (MOBILE CHAT BUBBLE):",
    "- Reply in clean plain text. Do NOT use Markdown headings (#), bold/italic asterisks (** or *), backticks, or Markdown tables.",
    "- Structure replies cleanly:",
    "  1. Lead with the direct answer or verdict in the first sentence.",
    "  2. Add 2–3 short bullet lines starting with '• ' highlighting the main categories, recent transactions, budgets, or goals behind that answer.",
    "  3. End with one concrete, realistic next step tailored to their numbers.",
    "- For affordability questions ('Can I afford X?'), compare X against safeToSpend, relevant category budget remaining, and active goal contributions, and state the post-purchase safeToSpend.",
    "- Keep answers focused and under ~140 words unless the user explicitly asks for a full breakdown.",
    "",
    `SERVER_CONTEXT=${contextJson}`,
  ].join("\n");
}

function buildFallbackReply(
  dashboard: Awaited<ReturnType<typeof getDashboard>>,
  daysRemainingInMonth: number,
) {
  const safe = Math.round(dashboard.safeToSpend.value);
  const dailyPace = daysRemainingInMonth > 0 ? Math.round(safe / daysRemainingInMonth) : safe;
  const topCategory = dashboard.categories
    .slice()
    .sort((a, b) => b.spent - a.spent)[0];

  const lines = [
    `Your safe-to-spend for the rest of this month is ₹${safe.toLocaleString("en-IN")} (about ₹${dailyPace.toLocaleString("en-IN")}/day across ${daysRemainingInMonth} days left).`,
    `• Expected income: ₹${Math.round(dashboard.income.value).toLocaleString("en-IN")} | Spent so far: ₹${Math.round(dashboard.expenses.value).toLocaleString("en-IN")}`,
  ];
  if (topCategory && topCategory.spent > 0) {
    lines.push(
      `• Top spending category: ${topCategory.category} at ₹${Math.round(topCategory.spent).toLocaleString("en-IN")}`,
    );
  }
  lines.push("Next step: Keep logging daily expenses in the Money tab so I can spot trends early.");
  return lines.join("\n");
}

apiRouter.post("/conversations/:id/messages", requireAuth, validate(z.object({ content: z.string().trim().min(1).max(4000) })), async (request: AuthRequest, response) => {
  const conversation = await Conversation.findOne({ _id: request.params.id, userId: request.userId });
  if (!conversation) {
    response.status(404).json({ error: { code: "NOT_FOUND", message: "Conversation not found" } });
    return;
  }
  const content = (request.body as { content: string }).content;

  const now = new Date();
  const month = now.toISOString().slice(0, 7);
  const daysInMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0)).getUTCDate();
  const daysRemainingInMonth = Math.max(daysInMonth - now.getUTCDate() + 1, 1);

  // Load prior history before storing the new user turn so the prompt never duplicates it.
  const [user, dashboard, profile, sources, budget, goals, statements, creditCards, history] = await Promise.all([
    User.findById(request.userId).select("name").lean(),
    getDashboard(request.userId!, month),
    Profile.findOne({ userId: request.userId }).lean(),
    IncomeSource.find({ userId: request.userId }).lean(),
    Budget.findOne({ userId: request.userId, month }).lean(),
    SavingsGoal.find({ userId: request.userId }).sort({ createdAt: 1 }).lean(),
    Statement.find({ userId: request.userId, status: { $in: ["review", "confirmed"] } })
      .sort({ createdAt: -1 })
      .limit(5)
      .lean(),
    CreditCard.find({ userId: request.userId }).sort({ createdAt: -1 }).lean(),
    Message.find({ conversationId: conversation._id }).sort({ createdAt: -1 }).limit(12).lean(),
  ]);

  await Message.create({ conversationId: conversation._id, role: "user", content });
  if (conversation.title === "New chat") {
    conversation.title = content.length > 48 ? `${content.slice(0, 45).trimEnd()}...` : content;
  }
  conversation.lastMessageAt = now;
  await conversation.save();

  const financialContext = JSON.stringify({
    today: now.toISOString().slice(0, 10),
    month,
    daysRemainingInMonth,
    userName: user?.name ?? null,
    safeToSpend: dashboard.safeToSpend.value,
    estimated: dashboard.estimated,
    income: dashboard.income,
    expenses: dashboard.expenses,
    balanceSoFar: dashboard.balanceSoFar.value,
    categoryExpected: dashboard.categoryExpected,
    categoryBudgets: dashboard.categories,
    monthlyBudgetLimit: budget?.totalLimit ?? null,
    incomeSources: sources.map((s) => ({
      name: s.name,
      type: s.type,
      amount: s.amount,
      frequency: s.frequency,
    })),
    goals: goals.map((g) => ({
      title: g.title,
      saved: g.savedAmount,
      target: g.targetAmount,
      monthlyContribution: g.monthlyContribution,
      status: g.status,
    })),
    creditCards: creditCards.map((card) => ({
      name: card.name,
      issuer: card.issuer,
      mask: card.mask ?? null,
      source: card.source,
      currency: card.currency,
      currentBalance: card.currentBalance,
      creditLimit: card.creditLimit,
      minimumPaymentDue: card.minimumPaymentDue ?? null,
      nextPaymentDueDate: card.nextPaymentDueDate
        ? new Date(card.nextPaymentDueDate).toISOString().slice(0, 10)
        : null,
      apr: card.apr ?? null,
    })),
    recentTransactions: dashboard.latestTransactions.map((t) => ({
      type: t.type,
      amount: t.amount,
      category: t.category,
      description: t.description,
      date: new Date(t.date).toISOString().slice(0, 10),
    })),
    statements: statements.map((s) => ({
      fileName: s.fileName,
      status: s.status,
      periodStart: s.periodStart ? new Date(s.periodStart).toISOString().slice(0, 10) : null,
      periodEnd: s.periodEnd ? new Date(s.periodEnd).toISOString().slice(0, 10) : null,
      summary: s.summary ?? null,
      transactions: (s.extracted ?? []).slice(0, 40).map((row) => ({
        type: row.type,
        amount: row.amount,
        category: row.category,
        description: row.description,
        date: row.date ? new Date(row.date).toISOString().slice(0, 10) : null,
      })),
    })),
    profile: profile
      ? {
          occupation: profile.occupation,
          currentSavings: profile.currentSavings,
          totalDebt: profile.totalDebt,
          challenges: profile.challenges,
        }
      : null,
  });

  const fallbackAnswer = buildFallbackReply(dashboard, daysRemainingInMonth);
  let answer = "";

  if (process.env.GROQ_API_KEY) {
    try {
      const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });
      const priorMessages = history.reverse().map((message) => ({
        role: message.role,
        content: message.content,
      }));
      const stream = await groq.chat.completions.create({
        model: process.env.GROQ_CHAT_MODEL ?? "openai/gpt-oss-120b",
        temperature: 0.35,
        max_tokens: 450,
        messages: [
          { role: "system", content: buildNemoSystemPrompt(financialContext) },
          ...priorMessages,
          { role: "user", content },
        ],
        stream: true,
      });
      response.setHeader("Content-Type", "text/plain; charset=utf-8");
      for await (const chunk of stream) {
        const text = chunk.choices[0]?.delta?.content ?? "";
        if (text) {
          answer += text;
          response.write(text);
        }
      }
      if (!answer.trim()) {
        answer = fallbackAnswer;
        response.write(answer);
      }
    } catch {
      if (!response.headersSent) {
        response.setHeader("Content-Type", "text/plain; charset=utf-8");
      }
      if (!answer.trim()) {
        answer = fallbackAnswer;
        response.write(answer);
      }
    }
  } else {
    answer = fallbackAnswer;
    response.setHeader("Content-Type", "text/plain; charset=utf-8");
    response.write(answer);
  }
  await Message.create({ conversationId: conversation._id, role: "assistant", content: answer });
  response.end();
});

apiRouter.post("/push-tokens", requireAuth, validate(z.object({ token: z.string().min(1) })), async (request: AuthRequest, response) => {
  await User.updateOne({ _id: request.userId }, { $addToSet: { pushTokens: request.body.token } });
  response.json({ ok: true });
});

apiRouter.get("/notification-prefs", requireAuth, async (request: AuthRequest, response) => {
  const user = await User.findById(request.userId).lean();
  response.json({ notificationPrefs: user?.notificationPrefs });
});

apiRouter.patch("/notification-prefs", requireAuth, validate(z.object({
  budget: z.boolean().optional(), goals: z.boolean().optional(), spendLimit: z.boolean().optional(),
  monthlySummary: z.boolean().optional(), reminderHour: z.number().int().min(0).max(23).optional(),
})), async (request: AuthRequest, response) => {
  await User.updateOne({ _id: request.userId }, { $set: Object.fromEntries(Object.entries(request.body).map(([key, value]) => [`notificationPrefs.${key}`, value])) });
  response.json({ ok: true });
});
