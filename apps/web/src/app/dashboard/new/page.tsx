"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { useMe } from "@/components/me-context";
import { Button, Card, ErrorNote, Loading, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { PLATFORM_DOMAIN } from "@/lib/config";
import { INDUSTRY_ICONS, slugify } from "@/lib/industries";
import type { BusinessDetail, Catalog } from "@/lib/types";
import { useApi } from "@/lib/use-api";

export default function NewBusinessPage() {
  const router = useRouter();
  const { reload } = useMe();
  const { data: catalog, error: catalogError } = useApi<Catalog>("/catalog");
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);
  const [industry, setIndustry] = useState("");
  const [style, setStyle] = useState("");
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  const address = slugEdited ? slug : slugify(name);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(undefined);
    try {
      const business = await api<BusinessDetail>("/businesses", {
        method: "POST",
        body: JSON.stringify({ name, slug: address, industry, style: catalog?.styles?.[industry] ? style : null }),
      });
      reload();
      router.push(`/dashboard/${business.id}`);
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  }

  if (catalogError) return <ErrorNote>{catalogError}</ErrorNote>;
  if (!catalog) return <Loading />;

  return (
    <form onSubmit={submit} className="mx-auto max-w-2xl space-y-6">
      <h1 className="text-2xl font-semibold text-slate-900">Create your business</h1>

      <Card title="Name and address" description="You can connect your own domain later.">
        <label className="block text-sm font-medium text-slate-700" htmlFor="name">
          Business name
        </label>
        <input
          id="name"
          required
          minLength={2}
          maxLength={120}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Luna Boutique"
          className={`mt-2 ${inputClass}`}
        />
        <label className="mt-5 block text-sm font-medium text-slate-700" htmlFor="slug">
          Web address
        </label>
        <div className="mt-2 flex items-center rounded-lg ring-1 ring-slate-300 focus-within:ring-2 focus-within:ring-indigo-600">
          <input
            id="slug"
            required
            minLength={2}
            maxLength={40}
            pattern="[a-z0-9]([a-z0-9-]*[a-z0-9])?"
            title="Lowercase letters, numbers and dashes"
            value={address}
            onChange={(e) => {
              setSlugEdited(true);
              setSlug(e.target.value.toLowerCase());
            }}
            className="min-w-0 flex-1 rounded-l-lg border-0 bg-white px-3 py-2 text-sm focus:outline-none"
          />
          <span className="rounded-r-lg bg-slate-50 px-3 py-2 text-sm text-slate-500">.{PLATFORM_DOMAIN}</span>
        </div>
      </Card>

      <Card title="What kind of business is it?" description="We'll switch on the right tools. You can change them any time.">
        <div className="grid gap-3 sm:grid-cols-2">
          {Object.entries(catalog.industries).map(([key, label]) => (
            <label
              key={key}
              className={`flex cursor-pointer items-center gap-3 rounded-lg p-3 ring-1 transition ${
                industry === key ? "bg-indigo-50 ring-2 ring-indigo-600" : "ring-slate-200 hover:bg-slate-50"
              }`}
            >
              <input
                type="radio"
                name="industry"
                value={key}
                required
                checked={industry === key}
                onChange={() => {
                  setIndustry(key);
                  setStyle(Object.keys(catalog.styles?.[key] ?? {})[0] ?? "");
                }}
                className="sr-only"
              />
              <span className="text-xl">{INDUSTRY_ICONS[key] ?? "✨"}</span>
              <span className="text-sm font-medium text-slate-800">{label}</span>
            </label>
          ))}
        </div>
        {catalog.styles?.[industry] && (
          <div className="mt-5">
            <p className="text-sm font-medium text-slate-700">{industry === "fitness" ? "What do you teach?" : "Which fits best?"}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {Object.entries(catalog.styles[industry]).map(([key, label]) => (
                <button key={key} type="button" onClick={() => setStyle(key)}
                  className={`rounded-full px-3 py-1.5 text-sm font-medium ring-1 ${style === key ? "bg-indigo-600 text-white ring-indigo-600" : "text-slate-700 ring-slate-300 hover:bg-slate-50"}`}>
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}
        {catalog.starter_notes?.[industry] && (
          <p className="mt-4 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 ring-1 ring-slate-200">
            <span className="font-semibold text-slate-800">We&apos;ll start you with: </span>
            {catalog.starter_notes[industry]} Edit or delete any of it.
          </p>
        )}
      </Card>

      <ErrorNote>{error}</ErrorNote>
      <div className="flex justify-end gap-3">
        <Button type="button" variant="secondary" onClick={() => router.back()}>
          Cancel
        </Button>
        <Button type="submit" disabled={saving || !industry}>
          {saving ? "Creating…" : "Create business"}
        </Button>
      </div>
    </form>
  );
}
