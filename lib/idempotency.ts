import { v4 as uuidv4 } from "uuid";

/**
 * Idempotency keys for a create form.
 *
 * WHY: The backend replays the stored response for a key it has already seen.
 * Reusing a key is therefore only safe when the exact same request is retried
 * (a timeout or a lost response). Any change to the data, or a new request after
 * a success, needs a new key, or the backend would answer with the old result.
 */
export function createIdempotencyKeys(generate: () => string = uuidv4) {
  let last: { request: string; key: string } | null = null;

  return {
    keyFor(endpoint: string, payload: unknown): string {
      const request = `${endpoint}\n${JSON.stringify(payload)}`;
      if (last?.request !== request) last = { request, key: generate() };
      return last.key;
    },
    succeeded() {
      last = null;
    },
  };
}
