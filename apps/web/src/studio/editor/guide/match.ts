/**
 * Matching a question to the Guide's topics, in the browser, free: words and phrases people use, forgiving
 * capitals, accents, UK spellings, plurals and small typos. For vague questions ("how do I change this?") the
 * selected block's topic wins.
 */
import { TOPICS as HOW_TO, type GuideTopic } from "./topics";
import { BLOCK_SETTINGS_TOPIC, BLOCK_TOPICS } from "./blocks";
import { CONTROLS, type GuideControl } from "./controls";

/** The whole manual: how-to topics, the settings every block has, and a page for every block. */
export const TOPICS: GuideTopic[] = [...HOW_TO, BLOCK_SETTINGS_TOPIC, ...BLOCK_TOPICS];

const SPELLING: Record<string, string> = {
  colour: "color", colours: "colors", favourite: "favorite", centre: "center", organise: "organize", customise: "customize",
  catalogue: "catalog", licence: "license", enquiries: "inquiries", cellphone: "phone", smartphone: "phone", mobiles: "mobile",
  pics: "photos", pic: "photo", img: "image", webpage: "page", website: "site", homepage: "home page", url: "address",
};

const STOP = new Set(["how", "do", "i", "can", "to", "the", "a", "an", "my", "me", "is", "it", "of", "on", "in", "and", "or", "for", "what", "where",
  "with", "want", "would", "like", "please", "you", "your", "this", "that", "be", "are", "does", "get", "make", "should", "there", "we", "our", "us",
  "from", "into", "onto", "about", "some", "any", "all", "at", "by", "as", "so", "just", "also", "than", "then", "when"]);

const VAGUE = /\b(this|that|it|here|these|those)\b/;

// Doing-words that fit almost any topic: they count, but less than the word for the thing itself
const GENERIC = new Set(["add", "change", "edit", "new", "show", "put", "create", "use", "update", "delete", "remove", "move", "set", "see", "look", "find", "help", "fix", "want"].map((w) => stem(w)));

export function normalize(text: string): string {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9/\s.-]/g, " ")
    .split(/\s+/).filter(Boolean).map((w) => SPELLING[w] ?? w).join(" ");
}

/** A rough stem: "photos" → "photo", "changing" → "chang", so word forms meet. */
export function stem(word: string): string {
  if (word.length <= 4) return word;
  return word.replace(/(ings|ing|ies|ied|es|ed|s)$/, (m) => (m === "ies" || m === "ied" ? "y" : ""));
}

function close(a: string, b: string): boolean {
  if (a === b) return true;
  const max = a.length >= 8 ? 2 : a.length >= 5 ? 1 : 0;
  if (!max || Math.abs(a.length - b.length) > max) return false;
  // edit distance, stopping early
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      best = Math.min(best, cur[j]!);
    }
    if (best > max) return false;
    prev = cur;
  }
  return prev[b.length]! <= max;
}

interface Prepared { topic: GuideTopic; phrases: string[][]; exact: string[]; singles: string[]; title: string[] }

const PREPARED: Prepared[] = TOPICS.map((topic) => {
  const toks = (s: string) => normalize(s).split(" ").filter((w) => w && !STOP.has(w)).map(stem);
  // Each word and phrase once ("colour", "colours", "colors" are all "color")
  // A phrase that's mostly small words ("make it live", "try it") only counts word for word, never as its one
  // leftover word ("live" would match "llamas live in Peru")
  const phrases = new Map<string, string[]>(), singles = new Set<string>(), exact = new Set<string>();
  for (const w of topic.words) {
    const t = toks(w);
    const several = normalize(w).split(" ").length > 1;
    if (t.length > 1) phrases.set(t.join(" "), t);
    else if (t.length === 1 && several) exact.add(normalize(w));
    else if (t.length === 1) singles.add(t[0]!);
  }
  return { topic, phrases: [...phrases.values()], exact: [...exact], singles: [...singles], title: [...new Set(toks(topic.title))] };
});

export interface Match { topic: GuideTopic; score: number }

/** Topics for a question, best first (only those with some match). `selected` is the selected block's type. */
export function matchTopics(question: string, selected?: string): Match[] {
  const norm = normalize(question);
  const words = norm.split(" ").filter((w) => w && !STOP.has(w)).map(stem);
  const has = (w: string) => words.some((q) => close(q, w));
  const exact = (w: string) => words.includes(w);
  const out: Match[] = [];
  for (const p of PREPARED) {
    let score = 0;
    for (const phrase of p.phrases) if (phrase.every(has)) score += 1.5 + phrase.length;
    for (const e of p.exact) if (` ${norm} `.includes(` ${e} `)) score += 3;
    for (const w of p.singles) {
      const weight = GENERIC.has(w) ? 0.8 : 2;
      if (exact(w)) score += weight; else if (has(w)) score += weight * 0.6;
    }
    for (const w of p.title) if (exact(w)) score += 0.5;
    // The selected block: its main topic (the first one about it) most, others a little
    if (selected && p.topic.blocks?.includes(selected) && (VAGUE.test(norm) || score > 0)) {
      const main = TOPICS.find((t) => t.blocks?.includes(selected)) === p.topic;
      score += VAGUE.test(norm) ? (main ? 3 : 1) : (main ? 1 : 0.5);
    }
    // A block's page is reference: when a how-to topic fits as well, the how-to answers
    if (p.topic.id.startsWith("block-")) score *= 0.85;
    if (score > 0) out.push({ topic: p.topic, score });
  }
  return out.sort((a, b) => b.score - a.score);
}

const CONTROL_TOKENS = CONTROLS.map((c) => ({
  c,
  toks: [...new Set(normalize(c.label.replace(/\(.*?\)/g, "")).split(" ").filter((w) => w && !STOP.has(w) && !/^[^a-z0-9]+$/.test(w)).map(stem))],
  phrase: normalize(c.label.replace(/\(.*?\)/g, "")).trim(),
}));

/** A control named in the question ("where is corner radius?"): every word of its name, or its name word for word. */
export function matchControl(question: string, selected?: string): GuideControl | undefined {
  const norm = normalize(question);
  const words = new Set(norm.split(" ").filter((w) => w && !STOP.has(w)).map(stem));
  let best: { c: GuideControl; score: number } | undefined;
  for (const { c, toks, phrase } of CONTROL_TOKENS) {
    if (!toks.length || toks.every((t) => GENERIC.has(t))) continue;
    const named = phrase.length > 3 && ` ${norm} `.includes(` ${phrase} `);
    if (!named && !toks.every((t) => words.has(t))) continue;
    let score = toks.length + (named ? 2 : 0) + (c.kind === "setting" ? 0.5 : 0);
    if (selected && c.blocks.includes(selected)) score += 1.5;
    if (selected && c.blocks.length && !c.blocks.includes(selected)) score -= 1;
    if (!best || score > best.score) best = { c, score };
  }
  return best && best.score >= 1.5 ? best.c : undefined;
}

/** The answer to give: a topic it's sure about, a control it found, or a few topics to choose from, or nothing. */
export function answerFor(question: string, selected?: string): { sure?: GuideTopic; maybe: GuideTopic[]; control?: GuideControl } {
  const ranked = matchTopics(question, selected);
  const [top, second] = ranked;
  const control = matchControl(question, selected);
  if (top && top.score >= 2 && (!second || top.score >= second.score * 1.25 || top.score - second.score >= 2)) {
    // A control named word for word beats a loose topic match ("where is corner radius" → the Corner radius box)
    const named = control && control.kind !== "command" && ` ${normalize(question)} `.includes(` ${normalize(control.label.replace(/\(.*?\)/g, "")).trim()} `);
    return { sure: top.topic, maybe: ranked.slice(1, 4).filter((m) => m.score >= top.score * 0.5).map((m) => m.topic), control: named && top.score < 5 ? control : undefined };
  }
  return { maybe: ranked.slice(0, 4).filter((m) => m.score >= 1.5).map((m) => m.topic), control };
}

export const topicById = (id: string) => TOPICS.find((t) => t.id === id);
