import { ldJson } from "@/lib/seo";

/** schema.org structured data for search engines (prices, dates, hours, ratings). */
export function JsonLd({ data }: { data: object | null }) {
  if (!data) return null;
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(data) }} />;
}
