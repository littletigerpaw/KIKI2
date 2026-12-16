import { API_URL } from "./config";

/**
 * Photos KIKI's image optimizer may resize: KIKI's own uploads (the API in development, the media storage in
 * production) and the stock photos templates start with. Keep in step with images.remotePatterns in next.config.ts.
 */
const MEDIA_URL = process.env.NEXT_PUBLIC_MEDIA_URL ?? "";
const ALLOWED = [`${API_URL}/uploads/`, ...(MEDIA_URL ? [`${MEDIA_URL.replace(/\/$/, "")}/`] : []), "https://picsum.photos/"];

/** Widths offered to browsers (each is in Next's default deviceSizes, so the optimizer accepts it). */
export const IMAGE_WIDTHS = [640, 828, 1200, 1920] as const;

/** A srcset of smaller copies (WebP/AVIF, resized and cached by Next's optimizer), or nothing for other photos. */
export function optimizedSrcSet(src: string): string | undefined {
  if (!ALLOWED.some((a) => src.startsWith(a)) || /\.(gif|svg)(\?|$)/i.test(src)) return undefined; // animations stay as they are
  return IMAGE_WIDTHS.map((w) => `/_next/image?url=${encodeURIComponent(src)}&w=${w}&q=75 ${w}w`).join(", ");
}
