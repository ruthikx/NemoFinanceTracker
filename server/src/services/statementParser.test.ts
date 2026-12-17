import assert from "node:assert/strict";
import {
  parseStatementLines,
  parseStatementWithLlm,
  reconstructLinesFromPdfItems,
  transactionFingerprint,
} from "./statementParser";

// 1. Line reconstruction using Y/X coordinates (out-of-order columns, no hasEOL)
const reconstructed = reconstructLinesFromPdfItems([
  { str: "12,340.50", transform: [1, 0, 0, 1, 450, 700] },
  { str: "12/12/2026", transform: [1, 0, 0, 1, 40, 700] },
  { str: "UPI/434712345678/SWIGGY", transform: [1, 0, 0, 1, 130, 700] },
  { str: "450.00", transform: [1, 0, 0, 1, 350, 700] },
  { str: "13 Dec 2026", transform: [1, 0, 0, 1, 40, 684] },
  { str: "SALARY CREDIT NEFT", transform: [1, 0, 0, 1, 130, 684] },
  { str: "50,000.00 Cr", transform: [1, 0, 0, 1, 350, 684] },
  { str: "62,340.50", transform: [1, 0, 0, 1, 450, 684] },
]);

assert.equal(reconstructed.length, 2);
assert.equal(reconstructed[0], "12/12/2026 UPI/434712345678/SWIGGY 450.00 12,340.50");
assert.equal(reconstructed[1], "13 Dec 2026 SALARY CREDIT NEFT 50,000.00 Cr 62,340.50");

// 2. Fallback reconstruction using hasEOL when transforms are absent
const eolLines = reconstructLinesFromPdfItems([
  { str: "Opening Balance", hasEOL: true },
  { str: "14/12/2026", hasEOL: false },
  { str: "UBER RIDE", hasEOL: false },
  { str: "₹ 220.00", hasEOL: true },
]);
assert.deepEqual(eolLines, ["Opening Balance", "14/12/2026 UBER RIDE ₹ 220.00"]);

// 3. Parse multi-line statement text (skip headers/balances, pick tx amount over trailing balance)
const sampleText = [
  "Statement Period: 01/12/2026 to 15/12/2026",
  "Opening Balance 01/12/2026 12,790.50",
  ...reconstructed,
  "14/12/2026 14/12/2026 UBER TRIP 220.00 Dr 62,120.50",
  "15/12/2026 AMAZON PAY SHOPPING 0.00 1,299.00 60,821.50",
  "Closing Balance 15/12/2026 60,821.50",
  "Page 1 of 2",
].join("\n");

const parsed = parseStatementLines(sampleText);
assert.equal(parsed.length, 4);

assert.equal(parsed[0].amount, 450);
assert.equal(parsed[0].type, "expense");
assert.equal(parsed[0].category, "food");
assert.equal(parsed[0].date.toISOString().slice(0, 10), "2026-12-12");

assert.equal(parsed[1].amount, 50000);
assert.equal(parsed[1].type, "income");
assert.equal(parsed[1].category, "income");
assert.equal(parsed[1].date.toISOString().slice(0, 10), "2026-12-13");

assert.equal(parsed[2].amount, 220);
assert.equal(parsed[2].type, "expense");
assert.equal(parsed[2].category, "transport");

assert.equal(parsed[3].amount, 1299);
assert.equal(parsed[3].type, "expense");
assert.equal(parsed[3].category, "shopping");

// 4. LLM fallback parser
async function runAsyncChecks() {
  const llmRows = await parseStatementWithLlm(
    "Unusual wrapped layout with coffee purchase on Dec 15 2026 for 180",
    async () =>
      '[{"date":"2026-12-15","description":"Blue Tokai Coffee","amount":180,"type":"expense","category":"food"}]',
  );
  assert.equal(llmRows.length, 1);
  assert.equal(llmRows[0].amount, 180);
  assert.equal(llmRows[0].category, "food");
  assert.equal(llmRows[0].confidence, 0.65);

  const emptyLlmRows = await parseStatementWithLlm("short", async () => "[]");
  assert.equal(emptyLlmRows.length, 0);
}

// 5. Fingerprint determinism for deduplication
const fpA = transactionFingerprint({
  date: new Date("2026-12-12T10:30:00Z"),
  amount: 450,
  type: "expense",
  description: "  Swiggy   Order ",
});
const fpB = transactionFingerprint({
  date: new Date("2026-12-12T00:00:00Z"),
  amount: 450,
  type: "expense",
  description: "swiggy order",
});
const fpC = transactionFingerprint({
  date: new Date("2026-12-12T00:00:00Z"),
  amount: 451,
  type: "expense",
  description: "swiggy order",
});
assert.equal(fpA, fpB);
assert.notEqual(fpA, fpC);

void runAsyncChecks().then(() => {
  console.log("statementParser tests passed");
});
