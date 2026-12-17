import mongoose, { Schema } from "mongoose";

const timestamps = { timestamps: true };

const userSchema = new Schema({
  email: { type: String, unique: true, lowercase: true, required: true, index: true },
  passwordHash: { type: String, required: true },
  name: { type: String, required: true },
  onboarding: {
    status: { type: String, enum: ["not_started", "in_progress", "complete"], default: "not_started" },
    step: { type: String, default: "about" },
    skipped: [{ type: String }],
  },
  notificationPrefs: {
    budget: { type: Boolean, default: true },
    goals: { type: Boolean, default: true },
    spendLimit: { type: Boolean, default: true },
    monthlySummary: { type: Boolean, default: true },
    reminderHour: { type: Number, default: 18 },
  },
  pushTokens: [{ type: String }],
  refreshTokenHash: { type: String },
}, timestamps);

export const User = mongoose.model("User", userSchema);

export const Profile = mongoose.model("Profile", new Schema({
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true, index: true },
  ageRange: String,
  employmentStatus: String,
  occupation: String,
  estimates: [{ category: String, amount: Number }],
  currentSavings: Number,
  totalDebt: Number,
  goals: [String],
  challenges: [String],
}, timestamps));

export const IncomeSource = mongoose.model("IncomeSource", new Schema({
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  name: { type: String, required: true },
  type: { type: String, required: true },
  amount: { type: Number, required: true, min: 0 },
  frequency: { type: String, enum: ["monthly", "annual", "weekly", "biweekly"], default: "monthly" },
  isPrimary: { type: Boolean, default: false },
}, timestamps));

export const Transaction = mongoose.model("Transaction", new Schema({
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  type: { type: String, enum: ["income", "expense"], required: true },
  amount: { type: Number, required: true, min: 0 },
  category: { type: String, required: true },
  description: { type: String, default: "" },
  date: { type: Date, required: true },
  origin: { type: String, enum: ["manual", "statement", "voice", "plaid"], default: "manual" },
  statementId: Schema.Types.ObjectId,
  cardId: { type: Schema.Types.ObjectId, ref: "CreditCard", index: true },
  plaidTransactionId: String,
  fingerprint: String,
}, timestamps)
  .index({ userId: 1, date: -1 })
  .index({ userId: 1, category: 1, date: -1 })
  .index({ userId: 1, fingerprint: 1 })
  .index(
    { userId: 1, plaidTransactionId: 1 },
    { unique: true, partialFilterExpression: { plaidTransactionId: { $type: "string" } } },
  ));

export const Budget = mongoose.model("Budget", new Schema({
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  month: { type: String, required: true },
  totalLimit: { type: Number, default: 0 },
  categories: [{ category: String, limit: Number }],
}, timestamps));
Budget.collection.createIndex({ userId: 1, month: 1 }, { unique: true }).catch(() => undefined);

export const SavingsGoal = mongoose.model("SavingsGoal", new Schema({
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  title: { type: String, required: true },
  targetAmount: { type: Number, required: true },
  savedAmount: { type: Number, default: 0 },
  targetDate: { type: Date, required: true },
  monthlyContribution: { type: Number, default: 0 },
  status: { type: String, enum: ["active", "completed"], default: "active" },
  contributions: [{ amount: Number, date: Date }],
}, timestamps));

export const Statement = mongoose.model("Statement", new Schema({
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  fileName: String,
  status: { type: String, enum: ["uploaded", "processing", "review", "confirmed", "failed"], default: "uploaded" },
  stage: String,
  errorCode: String,
  periodStart: Date,
  periodEnd: Date,
  extracted: [{
    date: Date,
    description: String,
    amount: Number,
    type: { type: String, enum: ["income", "expense"] },
    category: String,
    confidence: Number,
  }],
  summary: { income: Number, expense: Number, byCategory: Schema.Types.Mixed },
}, timestamps));

export const Conversation = mongoose.model("Conversation", new Schema({
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  title: { type: String, default: "New chat" },
  lastMessageAt: Date,
  memorySummary: { type: String, default: "" },
}, timestamps));

export const Message = mongoose.model("Message", new Schema({
  conversationId: { type: Schema.Types.ObjectId, required: true, index: true },
  role: { type: String, enum: ["user", "assistant"], required: true },
  content: { type: String, required: true },
  toolsUsed: [String],
}, timestamps).index({ conversationId: 1, createdAt: 1 }));

export const NotificationLog = mongoose.model("NotificationLog", new Schema({
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  type: String,
  dedupeKey: { type: String, unique: true },
  title: String,
  body: String,
  route: String,
  sentAt: Date,
}, timestamps));

export const PlaidItem = mongoose.model("PlaidItem", new Schema({
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  itemId: { type: String, required: true, unique: true },
  institutionId: String,
  institutionName: String,
  encryptedAccessToken: { type: String, required: true },
  transactionsCursor: { type: String, default: "" },
  lastSyncedAt: Date,
  status: { type: String, enum: ["active", "error", "disconnected"], default: "active" },
}, timestamps));

export const CreditCard = mongoose.model("CreditCard", new Schema({
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  source: { type: String, enum: ["plaid", "manual"], required: true, default: "manual" },
  plaidItemId: { type: Schema.Types.ObjectId, ref: "PlaidItem", index: true },
  plaidAccountId: String,
  name: { type: String, required: true },
  officialName: String,
  issuer: { type: String, default: "" },
  mask: String,
  currency: { type: String, default: "INR" },
  currentBalance: { type: Number, default: 0, min: 0 },
  creditLimit: { type: Number, default: 0, min: 0 },
  availableCredit: Number,
  lastStatementBalance: Number,
  minimumPaymentDue: Number,
  nextPaymentDueDate: Date,
  dueDayOfMonth: Number,
  apr: Number,
  lastSyncedAt: Date,
}, timestamps).index(
  { userId: 1, plaidAccountId: 1 },
  { unique: true, partialFilterExpression: { plaidAccountId: { $type: "string" } } },
));
