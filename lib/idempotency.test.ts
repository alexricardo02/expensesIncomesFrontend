import { describe, expect, it } from "vitest";
import { createIdempotencyKeys } from "@/lib/idempotency";

function counter() {
  let n = 0;
  return () => `key-${++n}`;
}

describe("createIdempotencyKeys", () => {
  it("reuses the key when an identical request is retried", () => {
    const keys = createIdempotencyKeys(counter());

    expect(keys.keyFor("/api/expenses", { amount: 5 })).toBe("key-1");
    expect(keys.keyFor("/api/expenses", { amount: 5 })).toBe("key-1");
  });

  it("uses a new key when the payload or the endpoint changes", () => {
    const keys = createIdempotencyKeys(counter());

    expect(keys.keyFor("/api/expenses", { amount: 5 })).toBe("key-1");
    expect(keys.keyFor("/api/expenses", { amount: 6 })).toBe("key-2");
    expect(keys.keyFor("/api/incomes", { amount: 6 })).toBe("key-3");
  });

  it("uses a new key after a success, even for the same payload", () => {
    const keys = createIdempotencyKeys(counter());

    expect(keys.keyFor("/api/expenses", { amount: 5 })).toBe("key-1");
    keys.succeeded();
    expect(keys.keyFor("/api/expenses", { amount: 5 })).toBe("key-2");
  });
});
