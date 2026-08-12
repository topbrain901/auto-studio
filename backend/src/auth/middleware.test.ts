import type { NextFunction, Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";
import { requireAdmin } from "./middleware.js";

function responseMock() {
  const status = vi.fn();
  const json = vi.fn();
  const response = { status, json } as unknown as Response;
  status.mockReturnValue(response);
  json.mockReturnValue(response);
  return { response, status, json };
}

describe("admin authorization", () => {
  it("rejects authenticated non-admin users", () => {
    const request = {
      user: { id: "user-1", email: "user@example.com", role: "user" },
    } as Request;
    const { response, status, json } = responseMock();
    const next = vi.fn() as NextFunction;

    requireAdmin(request, response, next);

    expect(status).toHaveBeenCalledWith(403);
    expect(json).toHaveBeenCalledWith({ error: "Admin access required." });
    expect(next).not.toHaveBeenCalled();
  });

  it("allows administrators", () => {
    const request = {
      user: { id: "admin-1", email: "admin@example.com", role: "admin" },
    } as Request;
    const { response } = responseMock();
    const next = vi.fn() as NextFunction;

    requireAdmin(request, response, next);

    expect(next).toHaveBeenCalledOnce();
  });
});
