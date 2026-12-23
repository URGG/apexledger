import type { Expenses, SpendingCategory, SpendingItem } from "../types/planner";

const KEYWORDS: Array<[SpendingCategory, string[]]> = [
  ["housing", ["rent", "mortgage", "apartment", "hoa", "landlord", "lease", "property"]],
  [
    "utilities",
    [
      "electric",
      "water",
      "sewer",
      "pg&e",
      "coned",
      "internet",
      "wifi",
      "wi-fi",
      "comcast",
      "xfinity",
      "spectrum",
      "verizon",
      "at&t",
      "att ",
      "t-mobile",
      "tmobile",
      "mint mobile",
      "utility",
    ],
  ],
  [
    "groceries",
    [
      "trader joe",
      "whole foods",
      "kroger",
      "safeway",
      "aldi",
      "costco",
      "sam's club",
      "publix",
      "wegmans",
      "heb",
      "sprouts",
      "grocer",
      "supermarket",
    ],
  ],
  [
    "transport",
    [
      "uber ",
      "lyft",
      "shell",
      "chevron",
      "exxon",
      "mobil",
      "gas",
      "fuel",
      "geico",
      "progressive",
      "state farm",
      "allstate",
      "auto ins",
      "parking",
      "toll",
      "transit",
      "metro",
      "mta",
      "bart",
    ],
  ],
  [
    "subscriptions",
    [
      "netflix",
      "spotify",
      "hulu",
      "disney",
      "hbo",
      "max ",
      "apple tv",
      "icloud",
      "youtube",
      "chatgpt",
      "openai",
      "patreon",
      "planet fitness",
      "equinox",
      "gym",
      "membership",
      "subscription",
      "audible",
      "xbox",
      "playstation",
    ],
  ],
  [
    "dining",
    [
      "chipotle",
      "starbucks",
      "dunkin",
      "doordash",
      "ubereats",
      "uber eats",
      "grubhub",
      "mcdonald",
      "chick-fil-a",
      "sweetgreen",
      "panera",
      "pizza",
      "sushi",
      "ramen",
      "coffee",
      "cafe",
      "boba",
      "restaurant",
      "dining",
      "lunch",
      "dinner",
    ],
  ],
  [
    "shopping",
    [
      "amazon",
      "amzn",
      "target",
      "walmart",
      "best buy",
      "apple store",
      "nike",
      "sephora",
      "nordstrom",
      "zara",
      "uniqlo",
      "ikea",
      "home depot",
      "ticketmaster",
      "airbnb",
      "airline",
      "hotel",
      "steam",
    ],
  ],
];

const CREDIT_IGNORE_RE = /(payment thank you|autopay|online payment|direct deposit|payroll|ach credit|refund|interest credit|cashback)/i;

export function autoCategorizeMerchant(merchant: string): SpendingCategory {
  const low = ` ${(merchant || "").toLowerCase()} `;
  for (const [cat, kws] of KEYWORDS) {
    if (kws.some((kw) => low.includes(kw))) return cat;
  }
  return "other";
}

export function rollupExpensesFromItems(items: SpendingItem[]): Expenses {
  const out: Expenses = { rent: 0, utilities: 0, groceries: 0, transport: 0, other: 0 };
  for (const item of items) {
    const amt = Math.max(0, Number(item.amount || 0));
    if (item.category === "housing") out.rent += amt;
    else if (item.category === "utilities") out.utilities += amt;
    else if (item.category === "groceries") out.groceries += amt;
    else if (item.category === "transport") out.transport += amt;
    else out.other += amt;
  }
  return {
    rent: Math.round(out.rent * 100) / 100,
    utilities: Math.round(out.utilities * 100) / 100,
    groceries: Math.round(out.groceries * 100) / 100,
    transport: Math.round(out.transport * 100) / 100,
    other: Math.round(out.other * 100) / 100,
  };
}

export function parseQuickExpenseText(raw: string): SpendingItem[] {
  const segments = raw
    .split(/[\n,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const parsed: SpendingItem[] = [];
  for (const seg of segments) {
    const match = seg.match(/^(.*?)\s*[:\-–]?\s*\$?\s*(\d[\d,]*(?:\.\d{1,2})?)\s*$/);
    if (!match) continue;
    const merchant = match[1].trim().replace(/[:\-–$]+$/, "").trim();
    const amount = Number(match[2].replace(/,/g, ""));
    if (!merchant || !Number.isFinite(amount) || amount <= 0) continue;
    parsed.push({
      merchant: merchant.slice(0, 60),
      amount: Math.round(amount * 100) / 100,
      category: autoCategorizeMerchant(merchant),
    });
  }
  return parsed;
}

function splitCsvRow(line: string): string[] {
  const cols: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      cols.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  cols.push(cur.trim());
  return cols;
}

export function parseBankStatementCsv(csvText: string): { items: SpendingItem[]; skippedCredits: number } {
  const lines = csvText
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return { items: [], skippedCredits: 0 };

  const headers = splitCsvRow(lines[0]).map((h) => h.toLowerCase());
  const descIdx = headers.findIndex((h) => /(description|merchant|name|payee|memo|details)/.test(h));
  const debitIdx = headers.findIndex((h) => h === "debit" || h.includes("outflow"));
  const amtIdx = headers.findIndex((h) => /(amount|amt|total|value)/.test(h));
  const typeIdx = headers.findIndex((h) => h === "type" || h.includes("transaction type"));
  const catIdx = headers.findIndex((h) => h === "category");

  const resolvedDescIdx = descIdx >= 0 ? descIdx : 1 < headers.length ? 1 : 0;
  const resolvedAmtIdx = debitIdx >= 0 ? debitIdx : amtIdx >= 0 ? amtIdx : headers.length - 1;

  // Detect sign convention: checking/Chase credit card CSVs often use negative amounts for expenses
  let negCount = 0;
  let posCount = 0;
  const parsedRows: Array<{ desc: string; num: number; typeVal: string; rawCat: string }> = [];

  for (let i = 1; i < Math.min(lines.length, 400); i++) {
    const cols = splitCsvRow(lines[i]);
    const desc = (cols[resolvedDescIdx] || "").replace(/^"+|"+$/g, "").trim();
    const rawNumStr = (cols[resolvedAmtIdx] || "").replace(/[$,\s]/g, "").replace(/^\((.*)\)$/, "-$1");
    const num = Number(rawNumStr);
    if (!desc || !Number.isFinite(num) || Math.abs(num) < 0.01) continue;
    const typeVal = typeIdx >= 0 ? (cols[typeIdx] || "").toLowerCase() : "";
    const rawCat = catIdx >= 0 ? (cols[catIdx] || "").toLowerCase() : "";
    if (num < 0) negCount++;
    else posCount++;
    parsedRows.push({ desc, num, typeVal, rawCat });
  }

  const expensesAreNegative = debitIdx < 0 && negCount > posCount;
  const grouped = new Map<string, SpendingItem>();
  let skippedCredits = 0;

  for (const r of parsedRows) {
    if (CREDIT_IGNORE_RE.test(r.desc) || r.typeVal.includes("payment") || r.typeVal.includes("credit")) {
      skippedCredits++;
      continue;
    }
    let expenseAmt = 0;
    if (debitIdx >= 0) {
      expenseAmt = Math.abs(r.num);
    } else if (expensesAreNegative) {
      if (r.num >= 0) {
        skippedCredits++;
        continue;
      }
      expenseAmt = Math.abs(r.num);
    } else {
      if (r.num < 0) {
        skippedCredits++;
        continue;
      }
      expenseAmt = r.num;
    }

    const cleanMerch = r.desc.replace(/\s+#\d+.*$/, "").replace(/\s{2,}/g, " ").slice(0, 60).trim();
    const catHint = r.rawCat ? autoCategorizeMerchant(`${cleanMerch} ${r.rawCat}`) : autoCategorizeMerchant(cleanMerch);
    const key = cleanMerch.toLowerCase();
    const prev = grouped.get(key);
    if (prev) {
      prev.amount = Math.round((prev.amount + expenseAmt) * 100) / 100;
    } else {
      grouped.set(key, {
        merchant: cleanMerch,
        amount: Math.round(expenseAmt * 100) / 100,
        category: catHint,
      });
    }
  }

  return {
    items: Array.from(grouped.values()).sort((a, b) => b.amount - a.amount).slice(0, 120),
    skippedCredits,
  };
}
