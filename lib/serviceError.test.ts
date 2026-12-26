import { describe, expect, it } from "vitest";
import { errorMessage } from "./serviceError";
import { getTranslation } from "./i18n/translations";

const t = (key: string) => key;

describe("errorMessage", () => {
  it.each([502, 503, 504])("is generic for a %i, whatever the body says", async (status) => {
    const html = new Response("<html>PostgreSQL is down</html>", { status });
    const json = Response.json({ message: "PostgreSQL is down" }, { status });

    expect(await errorMessage(html, t, "fallback")).toBe("errors.serviceUnavailable");
    expect(await errorMessage(json, t, "fallback")).toBe("errors.serviceUnavailable");
  });

  it("shows the message of any other error", async () => {
    expect(await errorMessage(Response.json({ message: "Email taken" }, { status: 409 }), t, "fallback")).toBe("Email taken");
  });

  it.each(["", "<html></html>", "null", "[]", '{"message":""}', '{"message":{"a":1}}'])(
    "falls back when the body has no message (%s)",
    async (body) => {
      expect(await errorMessage(new Response(body, { status: 400 }), t, "fallback")).toBe("fallback");
    },
  );
});

describe("outage texts", () => {
  it.each(["errors.serviceUnavailable", "errors.loadFailed"])("%s exists in every language", (key) => {
    const texts = ["en", "es", "de"].map((locale) => getTranslation(key, locale));

    expect(texts).not.toContain(key);
    expect(new Set(texts).size).toBe(3);
  });
});
