/** The backend stores 4 decimals and rejects amounts with more. */
export const MAX_DECIMALS = 4;

export type AmountResult = { ok: true; value: number } | { ok: false; reason: "invalid" | "tooManyDecimals" };

/** Translation keys of the message for a form field. */
export const AMOUNT_ERROR_KEYS = { invalid: "common.invalidAmount", tooManyDecimals: "common.tooManyDecimals" };

const INVALID: AmountResult = { ok: false, reason: "invalid" };

const PLAIN_NUMBER = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i;

/**
 * Reads a number with a decimal point. Digits left over from floating-point
 * arithmetic (0.30000000000000004) are removed; real extra decimals are an
 * error, so that no amount changes without the user knowing.
 */
export function parseAmount(text: string): AmountResult {
  const trimmed = text.trim();
  if (!PLAIN_NUMBER.test(trimmed)) return INVALID;
  const value = Number(trimmed);
  if (!Number.isFinite(value)) return INVALID;

  const decimalText = /e/i.test(trimmed) ? value.toFixed(20) : trimmed;
  const fraction = (decimalText.split(".")[1] ?? "").replace(/0+$/, "");
  if (fraction.length <= MAX_DECIMALS) return { ok: true, value };
  if (!isFloatArtifact(decimalText, fraction, value)) return { ok: false, reason: "tooManyDecimals" };
  return { ok: true, value: Number(value.toFixed(MAX_DECIMALS)) };
}

/** For form fields, where the kind of transaction gives the sign. */
export function parsePositiveAmount(text: string): AmountResult {
  const amount = parseAmount(text);
  return amount.ok && amount.value <= 0 ? INVALID : amount;
}

/** True when the number uses the full precision of a double and is a hair away from one with 4 decimals. */
function isFloatArtifact(decimalText: string, fraction: string, value: number): boolean {
  const significantDigits = decimalText.replace(/\D/g, "").replace(/^0+/, "").length;
  // WHY: Measured on the text, because a large double cannot represent the difference.
  const rest = Number(`0.${fraction.slice(MAX_DECIMALS)}`);
  const distance = Math.min(rest, 1 - rest) * 10 ** -MAX_DECIMALS;
  const tolerance = Math.min(8 * Number.EPSILON * Math.max(1, Math.abs(value)), 1e-7);
  return significantDigits >= 15 && distance <= tolerance;
}

/**
 * Reads an amount from a bank file, with a decimal point or a decimal comma.
 *
 * A single dot followed by exactly three digits ("1.234") is ambiguous. It is
 * read as a thousands separator; a single comma always is a decimal comma.
 */
export function parseLocalizedAmount(raw: string | undefined): AmountResult {
  const match = (raw ?? "").replace(/[\s'’]/g, "").match(/^([+-]?)([\d.,]+)(e[+-]?\d+)?/i);
  if (!match) return INVALID;
  const [, sign, digits, exponent = ""] = match;
  return parseAmount(sign + withDecimalPoint(digits, exponent !== "") + exponent);
}

function withDecimalPoint(digits: string, hasExponent: boolean): string {
  const lastDot = digits.lastIndexOf(".");
  const lastComma = digits.lastIndexOf(",");

  if (lastDot >= 0 && lastComma >= 0) {
    // The separator that comes last is the decimal one.
    return lastDot > lastComma ? digits.replace(/,/g, "") : digits.replace(/\./g, "").replace(",", ".");
  }
  if (/^\d{1,3}([.,]\d{3}){2,}$/.test(digits)) return digits.replace(/[.,]/g, "");
  if (!hasExponent && /^[1-9]\d{0,2}\.\d{3}$/.test(digits)) return digits.replace(".", "");
  return digits.replace(",", ".");
}
