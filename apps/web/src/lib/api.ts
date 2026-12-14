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

/** Uploads one photo for a business and returns its web address. */
/** Uploads a music file for KIKI Studio (MP3, M4A, OGG or WAV) and returns its address. */
export async function uploadAudio(businessId: string, file: File): Promise<string> {
  const email = getEmail();
  const body = new FormData();
  body.append("file", file);
  let res: Response;
  try {
    res = await fetch(`${API_URL}/businesses/${businessId}/uploads/audio`, { method: "POST", body, headers: email ? { Authorization: `Bearer dev:${email}` } : {} });
  } catch {
    throw new ApiError(0, "Can't reach the KIKI API to upload the music.");
  }
  if (!res.ok) throw new ApiError(res.status, await errorMessage(res));
  return (await res.json()).url;
}

export async function uploadPhoto(businessId: string, file: File): Promise<string> {
  const email = getEmail();
  const body = new FormData();
  body.append("file", file);
  let res: Response;
  try {
    res = await fetch(`${API_URL}/businesses/${businessId}/uploads`, {
      method: "POST",
      body,
      headers: email ? { Authorization: `Bearer dev:${email}` } : {},
    });
  } catch {
    throw new ApiError(0, "Can't reach the KIKI API to upload the photo.");
  }
  if (!res.ok) throw new ApiError(res.status, await errorMessage(res));
  return (await res.json()).url;
}
