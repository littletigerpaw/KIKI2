"use client";

import { API_URL } from "./config";
import { getEmail, signOut } from "./session";

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/**
 * The signed-in team member's token for KIKI's API ("Bearer …"), used by every request, upload, download and
 * KIKI Studio's live editing. This is the one place to change when Firebase sign-in is connected (send the Firebase
 * ID token instead of the development token).
 */
export function authToken(): string | null {
  const email = getEmail();
  return email ? `Bearer dev:${email}` : null;
}

export function authHeaders(): Record<string, string> {
  const token = authToken();
  return token ? { Authorization: token } : {};
}

/** Downloads a file from the KIKI API as the signed-in user (CSV exports, records archives…). */
export async function downloadFile(path: string, filename: string): Promise<void> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, { headers: authHeaders() });
  } catch {
    throw new ApiError(0, "Can't reach the KIKI API to download the file.");
  }
  if (!res.ok) throw new ApiError(res.status, await errorMessage(res));
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Calls the KIKI API as the signed-in user. */
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...authHeaders(),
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
  const body = new FormData();
  body.append("file", file);
  let res: Response;
  try {
    res = await fetch(`${API_URL}/businesses/${businessId}/uploads/audio`, { method: "POST", body, headers: authHeaders() });
  } catch {
    throw new ApiError(0, "Can't reach the KIKI API to upload the music.");
  }
  if (!res.ok) throw new ApiError(res.status, await errorMessage(res));
  return (await res.json()).url;
}

export async function uploadVideo(businessId: string, file: File): Promise<string> {
  const body = new FormData();
  body.append("file", file);
  let res: Response;
  try {
    res = await fetch(`${API_URL}/businesses/${businessId}/uploads/video`, { method: "POST", body, headers: authHeaders() });
  } catch {
    throw new ApiError(0, "Can't reach the KIKI API to upload the video.");
  }
  if (!res.ok) throw new ApiError(res.status, await errorMessage(res));
  return (await res.json()).url;
}

export async function uploadPhoto(businessId: string, file: File): Promise<string> {
  const body = new FormData();
  body.append("file", file);
  let res: Response;
  try {
    res = await fetch(`${API_URL}/businesses/${businessId}/uploads`, {
      method: "POST",
      body,
      headers: authHeaders(),
    });
  } catch {
    throw new ApiError(0, "Can't reach the KIKI API to upload the photo.");
  }
  if (!res.ok) throw new ApiError(res.status, await errorMessage(res));
  return (await res.json()).url;
}

/** Streams a text answer from the KIKI API (the Studio Guide), calling onText with each piece as it arrives. */
export async function streamText(path: string, body: unknown, onText: (text: string) => void, signal?: AbortSignal): Promise<void> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method: "POST", signal,
      headers: { "Content-Type": "application/json", ...authHeaders() },
      body: JSON.stringify(body),
    });
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new ApiError(0, "Can't reach the KIKI API. Check your connection and try again.");
  }
  if (res.status === 401) signOut();
  if (!res.ok) throw new ApiError(res.status, await errorMessage(res));
  if (!res.body) return onText(await res.text());
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const text = decoder.decode(value, { stream: true });
    if (text) onText(text);
  }
  const rest = decoder.decode();
  if (rest) onText(rest);
}
