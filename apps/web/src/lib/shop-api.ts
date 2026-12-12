"use client";

import { ApiError } from "./api";
import { API_URL } from "./config";

/**
 * Calls the store-facing API (/shop/...) as a shopper. Never sends the team sign-in,
 * even if an employee is signed in on this same address.
 */
export async function shopApi<T>(
  host: string,
  path: string,
  { customer, ...init }: RequestInit & { customer?: string | null } = {},
): Promise<T> {
  const sep = path.includes("?") ? "&" : "?";
  let res: Response;
  try {
    res = await fetch(`${API_URL}/shop${path}${sep}host=${encodeURIComponent(host)}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...(customer ? { Authorization: `Bearer dev-customer:${customer}` } : {}),
      },
    });
  } catch {
    throw new ApiError(0, "Can't reach the store right now. Please try again.");
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const detail = typeof body.detail === "string" ? body.detail : body.detail?.[0]?.msg;
    throw new ApiError(res.status, detail ?? `Something went wrong (${res.status})`);
  }
  return res.status === 204 ? (undefined as T) : res.json();
}
