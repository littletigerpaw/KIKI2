import Link from "next/link";
import type { ReactNode } from "react";
import type { PublicPost } from "@/lib/types";

// A post is plain text with a few simple marks, drawn as React elements (never as raw HTML):
//   ## Heading   ### Smaller heading   - bullet   1. numbered   > quote   **bold**   *italic*   [link text](https://...)

const INLINE = /\*\*([^*]+)\*\*|\*([^*]+)\*|\[([^\]]+)\]\(((?:https?:\/\/|mailto:|\/)[^\s)]+)\)/g;

function inline(text: string, base = ""): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(INLINE)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const key = `${m.index}`;
    if (m[1]) out.push(<strong key={key}>{m[1]}</strong>);
    else if (m[2]) out.push(<em key={key}>{m[2]}</em>);
    else if (m[3] && m[4]) {
      const external = /^https?:/.test(m[4]);
      out.push(<a key={key} href={m[4].startsWith("/") ? `${base}${m[4]}` : m[4]} className="font-medium text-[var(--store)] underline underline-offset-2"
        {...(external ? { target: "_blank", rel: "noopener noreferrer nofollow" } : {})}>{m[3]}</a>);
    }
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** The body of a post, from its simple text marks. */
export function PostBody({ body, base = "" }: { body: string; base?: string }) {
  const blocks = body.replace(/\r\n/g, "\n").split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
  return (
    <div className="space-y-5 text-[17px] leading-relaxed text-slate-700">
      {blocks.map((block, i) => {
        const lines = block.split("\n");
        if (block.startsWith("### ")) return <h3 key={i} className="pt-2 text-xl font-semibold text-slate-900">{inline(block.slice(4), base)}</h3>;
        if (block.startsWith("## ")) return <h2 key={i} className="pt-4 text-2xl font-bold text-slate-900">{inline(block.slice(3), base)}</h2>;
        if (lines.every((l) => /^[-*•] /.test(l)))
          return <ul key={i} className="list-disc space-y-1 pl-6">{lines.map((l, j) => <li key={j}>{inline(l.slice(2), base)}</li>)}</ul>;
        if (lines.every((l) => /^\d+[.)] /.test(l)))
          return <ol key={i} className="list-decimal space-y-1 pl-6">{lines.map((l, j) => <li key={j}>{inline(l.replace(/^\d+[.)] /, ""), base)}</li>)}</ol>;
        if (lines.every((l) => l.startsWith(">")))
          return <blockquote key={i} className="border-l-4 border-[var(--store)] pl-4 text-slate-600 italic">{inline(lines.map((l) => l.replace(/^>\s?/, "")).join(" "), base)}</blockquote>;
        return <p key={i}>{lines.flatMap((l, j) => (j ? [<br key={`b${j}`} />, ...inline(l, base)] : inline(l, base)))}</p>;
      })}
    </div>
  );
}

export function postDate(iso: string | null, timeZone?: string) {
  return iso ? new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone }) : "";
}

/** A post in a list: cover photo, date, title and the short summary. */
export function PostCard({ post, base, timeZone }: { post: PublicPost; base: string; timeZone?: string }) {
  return (
    <Link href={`${base}/news/${post.slug}`} className="group flex h-full flex-col overflow-hidden rounded-2xl bg-white ring-1 ring-slate-200 transition hover:ring-[var(--store)]">
      {post.cover_image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={post.cover_image} alt={post.cover_alt} loading="lazy" className="aspect-[16/9] w-full object-cover transition group-hover:scale-[1.02]" />
      ) : (
        <div className="flex aspect-[16/9] w-full items-center justify-center bg-[var(--store)]/10 text-4xl" aria-hidden>📰</div>
      )}
      <div className="flex flex-1 flex-col p-5">
        <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
          {post.pinned && <span className="mr-2 text-[var(--store)]">📌 Pinned</span>}{postDate(post.published_at, timeZone)}
        </p>
        <h3 className="mt-1 text-lg font-semibold text-slate-900 group-hover:text-[var(--store)]">{post.title}</h3>
        {post.excerpt && <p className="mt-2 line-clamp-3 text-sm text-slate-600">{post.excerpt}</p>}
        <span className="mt-auto pt-4 text-sm font-semibold text-[var(--store)]">Read more →</span>
      </div>
    </Link>
  );
}
