import type { AboutCopy, AiHelp, AiRewrite } from "@kiki-studio/editor";
import type { AiPagePlan, RebuildPlan } from "@kiki-studio/templates";
import { api } from "./api";

/** Whether AI writing help works for this business (Growth plan and up, once KIKI switches it on). */
export interface AiStatus { available: boolean; reason: "plan" | "off" | null; left: number }

export const aiStatus = (businessId: string) => api<AiStatus>(`/businesses/${businessId}/ai`);

const write = <T,>(businessId: string, task: string, text: string, notes = "") =>
  api<T>(`/businesses/${businessId}/ai/write`, { method: "POST", body: JSON.stringify({ task, text, notes }) });

/** AI writing help for KIKI Studio (Claude, through KIKI's API). */
export function aiHelp(businessId: string): AiHelp {
  return {
    rewrite: async (task: AiRewrite, text: string, notes?: string) => (await write<{ options: string[] }>(businessId, task, text, notes)).options,
    about: (notes: string) => write<AboutCopy>(businessId, "about", notes),
    seo: (pageText: string) => write<{ title: string; description: string }>(businessId, "seo", pageText),
    rebuild: (images: string[], text: string) =>
      api<RebuildPlan>(`/businesses/${businessId}/ai/rebuild`, { method: "POST", body: JSON.stringify({ images, text }) }),
    translate: async (language: string, items: { id: string; text: string }[]) =>
      (await api<{ items: { id: string; text: string }[] }>(`/businesses/${businessId}/ai/translate`, { method: "POST", body: JSON.stringify({ language, items }) })).items,
    sitemap: (wishes: string, siteText: string) => write<{ pages: { name: string; description: string }[] }>(businessId, "sitemap", wishes, siteText.slice(0, 4000)),
    page: (description: string, siteText: string) => write<AiPagePlan>(businessId, "page", description, siteText.slice(0, 4000)),
  };
}

/** Writes a blog post from a topic. */
export const writePost = (businessId: string, topic: string) => write<{ title: string; excerpt: string; body: string }>(businessId, "post", topic);

/** Options for a blog post's short summary. */
export const writeExcerpt = async (businessId: string, body: string) => (await write<{ options: string[] }>(businessId, "excerpt", body)).options;

/** Alt text for a photo. */
export const describeImage = async (businessId: string, src: string) =>
  (await api<{ alt: string }>(`/businesses/${businessId}/ai/describe-image`, { method: "POST", body: JSON.stringify({ src }) })).alt;
