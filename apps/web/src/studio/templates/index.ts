import { businessTemplates } from "./business";
import { commerceTemplates } from "./commerce";
import { communityTemplates } from "./community";
import { creativeTemplates } from "./creative";
import { moreTemplates } from "./more";
import { readableDoc } from "@kiki-studio/schema";
import { oneMainHeadline, type Category, type Template } from "./site";

export type { Category, Template } from "./site";
export type { Palette } from "./blocks";
// The builder and blocks are exported so other projects can write their own templates
export * as blocks from "./blocks";
export * from "./builder";

/** All 29 premade templates (text and buttons are made readable as each is created). */
export const templates: Template[] = [
  ...businessTemplates,
  ...creativeTemplates,
  ...commerceTemplates,
  ...communityTemplates,
  ...moreTemplates,
].map((t) => ({ ...t, create: () => readableDoc(oneMainHeadline(t.create())) }));

export const categories: Category[] = ["Business", "Portfolio", "Shop", "Food & Drink", "Events", "Personal", "App"];

export { sectionPresets, sectionCategories, paletteFor, type SectionPreset, type SectionCategory } from "./sections";
export { pagePresets, buildPage, buildAiPage, freePath, AI_SECTION_KINDS, AI_SECTION_GUIDE, type PagePreset, type AiPagePlan, type AiSection, type AiSectionKind } from "./pages";
export { buildRebuiltSite, type RebuildPlan } from "./rebuild";
