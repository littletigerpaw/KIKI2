"use client";

import { Card } from "@/components/ui";
import { CopyButton } from "./copy-button";
import type { FeedInfo } from "./types";

const STEPS: [string, string][] = [
  ["Instagram & Facebook Shops", "Meta Commerce Manager → Catalog → Data sources → Add items → Data feed → Use a URL. Paste the XML link and pick a daily schedule."],
  ["Google Shopping", "Google Merchant Center → Products → Add products → Add from a file → Enter a link to your file (scheduled fetch). Paste the XML link."],
  ["TikTok Shop & ads", "TikTok Ads Manager → Assets → Catalogs → Add products → Data feed → Scheduled feed. Paste the XML link."],
  ["Pinterest", "Pinterest Business → Catalogs → Add data source. Paste the CSV or XML link."],
];

export function Feeds({ feed }: { feed: FeedInfo }) {
  return (
    <Card
      title="Product feeds"
      description="Connect your products to Instagram, Facebook, Google, TikTok and Pinterest once. Prices, sales and stock stay up to date automatically."
    >
      <div className="space-y-2">
        {[
          ["XML (recommended)", feed.xml_url],
          ["CSV", feed.csv_url],
        ].map(([label, url]) => (
          <div key={label} className="flex items-center gap-3">
            <span className="w-36 shrink-0 text-sm font-medium text-slate-700">{label}</span>
            <code className="min-w-0 flex-1 truncate rounded-lg bg-slate-50 px-3 py-1.5 text-xs text-slate-700 ring-1 ring-slate-200">{url}</code>
            <CopyButton text={url} />
          </div>
        ))}
      </div>
      <p className="mt-3 text-sm text-slate-600">
        {feed.items} {feed.items === 1 ? "item" : "items"} in your feed (each size and color counts as one).
        {feed.products_without_photos > 0 && (
          <span className="text-amber-700">
            {" "}
            {feed.products_without_photos} {feed.products_without_photos === 1 ? "product is" : "products are"} left out
            because they have no photo.
          </span>
        )}
      </p>
      <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 ring-1 ring-amber-200">
        While KIKI runs on this computer, these links only work here. Platforms can read them once your store is online.
      </p>
      <ol className="mt-5 space-y-3">
        {STEPS.map(([name, how], i) => (
          <li key={name} className="flex gap-3 text-sm">
            <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-xs font-semibold text-indigo-700">{i + 1}</span>
            <span>
              <span className="font-semibold text-slate-900">{name}:</span> <span className="text-slate-600">{how}</span>
            </span>
          </li>
        ))}
      </ol>
    </Card>
  );
}
