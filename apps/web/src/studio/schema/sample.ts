import type { DesignDocument } from "./schema";

export const sampleDocument: DesignDocument = {
  version: 1,
  id: "doc_1",
  name: "My First Site",
  theme: { primaryColor: "#4f6bff", fontFamily: "system-ui, sans-serif" },
  targets: { web: true, desktop: true, mobile: false },
  pages: [{ id: "page_home", name: "Home", path: "/", rootId: "root" }],
  nodes: {
    root: {
      id: "root",
      type: "container",
      props: { direction: "column", gap: 16 },
      style: { padding: 32 },
      children: ["title", "intro", "cta"],
    },
    title: {
      id: "title",
      type: "heading",
      props: { text: "Welcome to KIKI Studio", level: 1 },
      style: { color: "#1e1e2f" },
      children: [],
    },
    intro: {
      id: "intro",
      type: "text",
      props: { text: "This page was rendered from a JSON design document." },
      style: { fontSize: 18, color: "#555555" },
      children: [],
    },
    cta: {
      id: "cta",
      type: "button",
      props: { label: "Get started", href: "#" },
      style: { backgroundColor: "#4f6bff", color: "#ffffff", padding: 12, borderRadius: 6 },
      children: [],
    },
  },
};
