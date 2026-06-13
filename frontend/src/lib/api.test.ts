import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearAccessToken, getAccessToken, setAccessToken } from "./api.js";

describe("access token localStorage persistence", () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => store.set(key, value),
        removeItem: (key: string) => store.delete(key),
      },
    });
  });

  it("stores the access token until it is explicitly cleared", () => {
    setAccessToken("token-value");

    expect(getAccessToken()).toBe("token-value");

    clearAccessToken();
    expect(getAccessToken()).toBe("");
  });
});
