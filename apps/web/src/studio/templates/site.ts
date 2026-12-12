import type { DesignDocument } from "@kiki-studio/schema";
import { buildDocument, type PageSpec } from "./builder";
import type { Palette } from "./blocks";

export type Category = "Business" | "Portfolio" | "Shop" | "Food & Drink" | "Events" | "Personal" | "App";

export interface Template {
  id: string;
  name: string;
  /** One of the built-in categories, or any name a host app uses (e.g. an industry). */
  category: Category | (string & {});
  description: string;
  /** Builds a fresh copy (new IDs every time, so it can be edited freely). */
  create: () => DesignDocument;
}

export function site(c: Palette, name: string, pages: PageSpec[], targets?: DesignDocument["targets"]): DesignDocument {
  return buildDocument({
    name,
    primaryColor: c.primary,
    fontFamily: c.font,
    background: c.bg,
    textColor: c.text,
    pages,
    targets,
  });
}
