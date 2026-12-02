"use client";

import { API_URL } from "./config";
import { getEmail, signOut } from "./session";

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** Calls the KIKI API as the signed-in user. */
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const email = getEmail();
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...(email ? { Authorization: `Bearer dev:${email}` } : {}),
        ...init.headers,
      },
    });
  } catch {
    throw new ApiError(0, "Can't reach the KIKI API. Is the backend running on " + API_URL + "?");
  }
  if (res.status === 401) signOut();
  if (!res.ok) throw new ApiError(res.status, await errorMessage(res));
  return res.status === 204 ? (undefined as T) : res.json();
}

async function errorMessage(res: Response): Promise<string> {
  try {
    const body = await res.json();
    if (typeof body.detail === "string") return body.detail;
    if (Array.isArray(body.detail) && body.detail[0]?.msg) {
      const first = body.detail[0];
      const field = first.loc?.[first.loc.length - 1];
      return field ? `${field}: ${first.msg}` : first.msg;
    }
  } catch {}
  return `Something went wrong (${res.status})`;
}
