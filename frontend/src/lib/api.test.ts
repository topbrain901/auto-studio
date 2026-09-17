import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearAccessToken,
  filenameFromContentDisposition,
  getAccessToken,
  setAccessToken,
} from "./api.js";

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

describe("Content-Disposition filename parsing", () => {
  it("prefers filename* and normalizes legacy double encoding", () => {
    expect(filenameFromContentDisposition(
      "attachment; filename=\"wrong.docx\"; filename*=UTF-8''Acme_Senior%2520Engineer.pdf",
    )).toBe("Acme_Senior Engineer.pdf");
  });

  it("falls back safely when an encoded filename is malformed", () => {
    expect(filenameFromContentDisposition(
      "attachment; filename*=UTF-8''resume%E0%A4%A.pdf",
    )).toBe("resume%E0%A4%A.pdf");
    expect(filenameFromContentDisposition(
      "attachment; filename=Acme%20Engineer.docx",
    )).toBe("Acme Engineer.docx");
  });
});
