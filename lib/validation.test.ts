import { describe, expect, it } from "vitest";
import { isPasswordValid, isValidEmail } from "@/lib/validation";

describe("isValidEmail", () => {
  it("accepts a well-formed address and trims spaces", () => {
    expect(isValidEmail("  user@example.com ")).toBe(true);
  });

  it("rejects an address without a domain", () => {
    expect(isValidEmail("user@")).toBe(false);
  });
});

describe("isPasswordValid", () => {
  it("requires length, an uppercase letter, a number and a symbol", () => {
    expect(isPasswordValid("Abcdef1!")).toBe(true);
    expect(isPasswordValid("abcdef1!")).toBe(false);
  });
});
