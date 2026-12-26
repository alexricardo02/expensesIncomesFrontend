import { describe, expect, it } from "vitest";
import { parseAmount, parseLocalizedAmount, parsePositiveAmount } from "./amount";

const ok = (value: number) => ({ ok: true, value });
const tooManyDecimals = { ok: false, reason: "tooManyDecimals" };
const invalid = { ok: false, reason: "invalid" };

describe("parseAmount", () => {
  it.each([
    ["12", 12],
    ["12.5", 12.5],
    ["12.3456", 12.3456],
    ["-12.34", -12.34],
    ["12.340000", 12.34],
    ["1000000000000", 1000000000000],
  ])("keeps %s", (text, value) => {
    expect(parseAmount(text)).toEqual(ok(value));
  });

  it.each([
    ["0.30000000000000004", 0.3],
    ["0.7999999999999999", 0.8],
    ["-0.30000000000000004", -0.3],
    ["1234.5600000000002", 1234.56],
    ["100000000.30000001", 100000000.3],
  ])("removes the float artifact of %s", (text, value) => {
    expect(parseAmount(text)).toEqual(ok(value));
  });

  it.each(["1.23456", "0.00001", "1.00000001", "0.1000000001", "10000000000.12344", "100000000000.12341", "1e-7"])(
    "reports the decimals of %s instead of rounding",
    (text) => {
      expect(parseAmount(text)).toEqual(tooManyDecimals);
    },
  );

  it.each(["", "  ", "abc", "1,5", "Infinity", "1.2.3"])("rejects %j", (text) => {
    expect(parseAmount(text)).toEqual(invalid);
  });
});

describe("parseLocalizedAmount", () => {
  it.each([
    // Decimal point
    ["12.50", 12.5],
    ["-12.5", -12.5],
    ["0.5", 0.5],
    ["0.125", 0.125],
    ["1234.5", 1234.5],
    ["1,234.56", 1234.56],
    ["1,234,567.89", 1234567.89],
    // Decimal comma
    ["12,50", 12.5],
    ["-1.234,56", -1234.56],
    ["1.234.567,89", 1234567.89],
    ["1 234,50", 1234.5],
    ["1'234.50", 1234.5],
    // Thousands only
    ["1.234", 1234],
    ["1.234.567", 1234567],
    ["1,234,567", 1234567],
    // Others
    ["12.50 EUR", 12.5],
    ["1.5E+3", 1500],
    ["+7", 7],
  ])("reads %s", (text, value) => {
    expect(parseLocalizedAmount(text)).toEqual(ok(value));
  });

  it.each([
    ["0.30000000000000004", 0.3],
    ["0,30000000000000004", 0.3],
  ])("removes the float artifact of %s", (text, value) => {
    expect(parseLocalizedAmount(text)).toEqual(ok(value));
  });

  it.each(["1.23456", "1,23456", "1.234,56789"])("reports the decimals of %s", (text) => {
    expect(parseLocalizedAmount(text)).toEqual(tooManyDecimals);
  });

  it.each([undefined, "", "abc", "€", ".", "1.2.3", "1,2,3"])("rejects %j", (text) => {
    expect(parseLocalizedAmount(text)).toEqual(invalid);
  });
});

describe("parsePositiveAmount", () => {
  it.each(["0", "-1", "abc"])("rejects %s", (text) => {
    expect(parsePositiveAmount(text)).toEqual(invalid);
  });

  it("keeps the other results", () => {
    expect(parsePositiveAmount("1.5")).toEqual(ok(1.5));
    expect(parsePositiveAmount("1.23456")).toEqual(tooManyDecimals);
  });
});
