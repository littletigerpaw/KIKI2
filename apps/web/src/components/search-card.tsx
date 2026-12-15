"use client";

import { useEffect, useState } from "react";
import { Button, Card, ErrorNote, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { siteUrl } from "@/lib/industries";

interface SearchSettings { google: string; bing: string }

/** Google & search engines: where to submit the store, and the verification codes Search Console / Bing ask for. */
export function SearchCard({ businessId, address }: { businessId: string; address?: string }) {
  const [data, setData] = useState<SearchSettings | null>(null);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string>();
  useEffect(() => { api<SearchSettings>(`/businesses/${businessId}/search-settings`).then(setData, (e) => setError(e.message)); }, [businessId]);
  const save = async () => {
    if (!data) return;
    setError(undefined);
    try {
      setData(await api<SearchSettings>(`/businesses/${businessId}/search-settings`, { method: "PUT", body: JSON.stringify(data) }));
      setSaved(true);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const site = address ? siteUrl(address) : null;
  return (
    <Card title="Google & search engines" description="Your store is ready for search engines: page titles and descriptions, a sitemap, business details for Google, and private pages kept out. To get found faster, add it to Google Search Console.">
      <ol className="mb-4 list-decimal space-y-1 pl-5 text-sm text-slate-600">
        <li>Open <a className="font-medium text-indigo-600 hover:underline" href="https://search.google.com/search-console" target="_blank" rel="noreferrer">Google Search Console</a> and add your site{site ? <> (<code className="text-xs">{site}</code>)</> : null} as a <strong>URL prefix</strong> property.</li>
        <li>Choose <strong>HTML tag</strong> and paste the tag (or just the code) below. Save, then press <strong>Verify</strong> in Search Console.</li>
        <li>In Search Console → Sitemaps, submit <code className="text-xs">{site ? `${site}/sitemap.xml` : "sitemap.xml"}</code>.</li>
      </ol>
      {data && (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-medium text-slate-700">Google verification
            <input className={`mt-1 ${inputClass}`} value={data.google} placeholder='<meta name="google-site-verification" …>'
              onChange={(e) => { setData({ ...data, google: e.target.value }); setSaved(false); }} />
          </label>
          <label className="text-sm font-medium text-slate-700">Bing verification (optional)
            <input className={`mt-1 ${inputClass}`} value={data.bing} placeholder='<meta name="msvalidate.01" …>'
              onChange={(e) => { setData({ ...data, bing: e.target.value }); setSaved(false); }} />
          </label>
        </div>
      )}
      <div className="mt-3 flex items-center gap-3">
        <Button onClick={save} disabled={!data}>Save</Button>
        {saved && <span className="text-sm text-emerald-700">Saved. Your store now shows the codes; go back and press Verify.</span>}
      </div>
      <div className="mt-2"><ErrorNote>{error}</ErrorNote></div>
      <p className="mt-3 text-xs text-slate-500">New sites usually appear on Google within a few days to a few weeks. Search engines decide the ranking; good page titles, descriptions and real content help most.</p>
    </Card>
  );
}
