import { isCalendarDate } from "./dates.js";
import { garageExamples } from "./garage-examples.js";

const currency = new Intl.NumberFormat("uk-UA", { style: "currency", currency: "UAH" });
const month = new Intl.DateTimeFormat("uk-UA", { month: "long", year: "numeric", timeZone: "UTC" });
const decimal = new Intl.NumberFormat("uk-UA", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export const tableAmount = (amount) => decimal.format(amount / 100);
export const money = (amount) => currency.format(amount / 100);
const separator = " – ";
const maxPayment = 100000000;

export const validMonth = (value) =>
  /^\d{4}-(0[1-9]|1[0-2])$/.test(value) && !value.startsWith("0000");

export function monthPeriod(start, end) {
  return end === start ? start : start + separator + end;
}

export function parsePeriod(text) {
  const parts = /^(\d{2})\.(\d{4})(?:\s*[-–—]\s*(\d{2})\.(\d{4}))?$/.exec(text.trim());
  if (!parts) return null;
  const [, startMonth, startYear, endMonth, endYear] = parts;
  const start = startYear + "-" + startMonth;
  const end = endYear ? endYear + "-" + endMonth : start;
  return validMonth(start) && validMonth(end) && start <= end ? monthPeriod(start, end) : null;
}

export const periodLabel = (period) =>
  period
    .split(separator)
    .map((value) => month.format(new Date(value + "-01T00:00:00Z")))
    .join(separator);

export function parseAmount(text) {
  const parts = /^(\d{1,7})(?:[,.](\d{1,2}))?$/.exec(text.trim());
  if (!parts) return null;
  const amount = Number(parts[1]) * 100 + Number((parts[2] ?? "").padEnd(2, "0"));
  return validAmount(amount) ? amount : null;
}

const validAmount = (amount) => Number.isInteger(amount) && amount >= 1 && amount <= maxPayment;

export const receiptPurposes = { electricity: "Світло", contributions: "Членські внески" };

const storageKey = (kind, id) => `cooperative.demo.${kind}.v1.${id}`;

function storedEntries(kind, id) {
  const saved = JSON.parse(localStorage.getItem(storageKey(kind, id)) ?? "[]");
  if (!Array.isArray(saved)) throw new Error("Invalid payments");
  return saved.filter((item) => {
    if (!item || !isCalendarDate(item.date) || !validAmount(item.amount)) return false;
    if (typeof item.period !== "string") return false;
    const parts = item.period.split(separator);
    if (parts.length > 2 || !parts.every(validMonth) || parts[0] > parts.at(-1)) return false;
    return (
      kind !== "receipts" ||
      (Object.hasOwn(receiptPurposes, item.purpose) && typeof item.receipt === "string")
    );
  });
}

function garageEntryHistory(kind, id, examples = []) {
  try {
    const saved = storedEntries(kind, id);
    return {
      entries: [...saved.reverse(), ...examples].sort((a, b) => b.date.localeCompare(a.date)),
      available: true,
    };
  } catch {
    return {
      entries: examples.slice().sort((a, b) => b.date.localeCompare(a.date)),
      available: false,
    };
  }
}

function exampleReceipts(id) {
  const example = garageExamples.get(id);
  return Object.keys(receiptPurposes).flatMap((purpose) =>
    (example?.[purpose] ?? []).map((item) => ({ ...item, purpose })),
  );
}

export function garageReceiptHistory(id) {
  const examples = exampleReceipts(id);
  try {
    const entries = new Map(examples.map((item) => [item.receipt, item]));
    for (const item of storedEntries("receipts", id)) entries.set(item.receipt, item);
    return {
      available: true,
      entries: [...entries.values()].reverse().sort((a, b) => b.date.localeCompare(a.date)),
    };
  } catch {
    return { available: false, entries: examples.sort((a, b) => b.date.localeCompare(a.date)) };
  }
}

export function updateGarageReceipt(id, receipt, fields) {
  const entries = storedEntries("receipts", id);
  const previous =
    entries.find((item) => item.receipt === receipt) ??
    exampleReceipts(id).find((item) => item.receipt === receipt);
  if (!previous) throw new Error("Receipt not found");
  const updated = { ...fields, receipt };
  localStorage.setItem(
    storageKey("receipts", id),
    JSON.stringify([...entries.filter((item) => item.receipt !== receipt), updated]),
  );
}

export function garagePaymentHistory(purpose, id) {
  const receipts = garageReceiptHistory(id);
  const legacy = garageEntryHistory(purpose, id);
  return {
    available: receipts.available && legacy.available,
    entries: [
      ...receipts.entries.filter((item) => item.purpose === purpose),
      ...legacy.entries,
    ].sort((a, b) => b.date.localeCompare(a.date)),
  };
}

// Demo balances cover unpaid dues after paidThrough and through November 2026.
export function contributionDebt(id) {
  const example = garageExamples.get(id);
  if (!example) return null;
  const monthIndex = (date) => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7));
  const first = monthIndex(example.paidThrough) + 1;
  const last = monthIndex("2026-11");
  const coveredAmount = (entry, firstMonth) => {
    const range = entry.period.split(separator).map(monthIndex);
    const start = range[0],
      end = range.at(-1);
    const overlap = Math.max(0, Math.min(end, last) - Math.max(start, firstMonth) + 1);
    return Math.round((entry.amount * overlap) / (end - start + 1));
  };
  try {
    const originals = new Map(exampleReceipts(id).map((entry) => [entry.receipt, entry]));
    let paid = 0;
    for (const entry of storedEntries("receipts", id)) {
      const original = originals.get(entry.receipt);
      if (original?.purpose === "contributions") paid -= coveredAmount(original, 0);
      if (entry.purpose === "contributions") paid += coveredAmount(entry, original ? 0 : first);
    }
    for (const entry of storedEntries("contributions", id)) paid += coveredAmount(entry, first);
    return Math.max(0, example.debt - paid);
  } catch {
    return null;
  }
}

export function saveGarageReceipt(id, entry) {
  const entries = storedEntries("receipts", id);
  const lastNumber = Math.max(
    0,
    ...entries.map((item) => Number(item.receipt.match(/^ДЕМО-(\d+)$/)?.[1]) || 0),
  );
  const receipt = `ДЕМО-${String(lastNumber + 1).padStart(3, "0")}`;
  localStorage.setItem(
    storageKey("receipts", id),
    JSON.stringify([...entries, { ...entry, receipt }]),
  );
}
