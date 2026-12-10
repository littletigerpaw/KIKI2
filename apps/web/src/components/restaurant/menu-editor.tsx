"use client";

import { useRef, useState, type FormEvent } from "react";
import { Button, Card, ErrorNote, Loading, inputClass } from "@/components/ui";
import { api, uploadPhoto } from "@/lib/api";
import { TAG_LABELS } from "@/lib/bag";
import { money, toCents, toDollars } from "@/lib/money";
import type { ChoiceGroup, MenuItem, MenuSection, MenuTag } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { ask, confirmAction } from "@/lib/dialog";

export function MenuEditor({ businessId, manager }: { businessId: string; manager: boolean }) {
  const base = `/businesses/${businessId}/menu`;
  const { data: menu, error, reload, setData } = useApi<MenuSection[]>(base);
  const [editing, setEditing] = useState<{ item?: MenuItem; sectionId: string } | null>(null);
  const [newSection, setNewSection] = useState("");
  const [actionError, setActionError] = useState<string>();

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!menu) return <Loading />;

  async function addSection(e: FormEvent) {
    e.preventDefault();
    await api(`${base}/sections`, { method: "POST", body: JSON.stringify({ name: newSection, position: menu!.length }) });
    setNewSection("");
    reload();
  }

  async function renameSection(s: MenuSection) {
    const name = (await ask("Section name", { value: s.name }));
    if (!name?.trim()) return;
    await api(`${base}/sections/${s.id}`, { method: "PUT", body: JSON.stringify({ name, description: s.description, position: s.position }) });
    reload();
  }

  async function deleteSection(s: MenuSection) {
    if (!(await confirmAction(`Delete "${s.name}" and its ${s.items.length} items?`))) return;
    await api(`${base}/sections/${s.id}`, { method: "DELETE" });
    reload();
  }

  async function soldOut(item: MenuItem) {
    setActionError(undefined);
    try {
      const updated = await api<MenuItem>(`${base}/items/${item.id}/sold-out`, { method: "PATCH", body: JSON.stringify({ sold_out: !item.sold_out }) });
      setData(menu!.map((s) => ({ ...s, items: s.items.map((i) => (i.id === item.id ? updated : i)) })));
    } catch (e) {
      setActionError((e as Error).message);
    }
  }

  return (
    <Card title="Menu" description="Sections and dishes customers order from. Anyone on the team can mark a dish sold out during service.">
      <ErrorNote>{actionError}</ErrorNote>
      {menu.length === 0 && <p className="mb-4 rounded-lg bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">Start with a section, like Starters or Pizza.</p>}
      <div className="space-y-8">
        {menu.map((s) => (
          <section key={s.id}>
            <div className="flex items-center gap-3 border-b border-slate-200 pb-2">
              <h3 className="font-semibold text-slate-900">{s.name}</h3>
              {manager && (
                <>
                  <button onClick={() => renameSection(s)} className="text-xs text-slate-500 hover:text-slate-800">Rename</button>
                  <button onClick={() => deleteSection(s)} className="text-xs text-slate-400 hover:text-red-600">Delete</button>
                  <button onClick={() => setEditing({ sectionId: s.id })} className="ml-auto text-sm font-semibold text-indigo-600 hover:text-indigo-500">+ Add dish</button>
                </>
              )}
            </div>
            {editing && editing.sectionId === s.id && !editing.item && (
              <ItemForm businessId={businessId} sections={menu} sectionId={s.id} onDone={() => { setEditing(null); reload(); }} />
            )}
            <ul className="divide-y divide-slate-100">
              {s.items.map((item) =>
                editing?.item?.id === item.id ? (
                  <li key={item.id}>
                    <ItemForm businessId={businessId} sections={menu} sectionId={s.id} item={item} onDone={() => { setEditing(null); reload(); }} />
                  </li>
                ) : (
                  <li key={item.id} className="flex items-center gap-4 py-3">
                    {item.image_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={item.image_url} alt="" className="size-12 shrink-0 rounded-lg object-cover" />
                    ) : (
                      <span className="size-12 shrink-0 rounded-lg bg-slate-100" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className={`font-medium ${item.sold_out ? "text-slate-400 line-through" : "text-slate-900"}`}>{item.name}</p>
                      <p className="truncate text-sm text-slate-500">
                        {money(item.price_cents)}
                        {item.choices.length > 0 && ` · choices: ${item.choices.map((g) => g.name).join(", ")}`}
                        {item.tags.length > 0 && ` · ${item.tags.map((t) => TAG_LABELS[t]).join(", ")}`}
                      </p>
                    </div>
                    <button
                      onClick={() => soldOut(item)}
                      className={`rounded-full px-3 py-1 text-xs font-semibold ring-1 ${item.sold_out ? "bg-red-50 text-red-700 ring-red-200" : "text-slate-600 ring-slate-300 hover:bg-slate-50"}`}
                    >
                      {item.sold_out ? "Sold out · undo" : "Mark sold out"}
                    </button>
                    {manager && <button onClick={() => setEditing({ item, sectionId: s.id })} className="text-sm font-medium text-indigo-600 hover:text-indigo-500">Edit</button>}
                  </li>
                ),
              )}
            </ul>
          </section>
        ))}
      </div>
      {manager && (
        <form onSubmit={addSection} className="mt-6 flex gap-2 border-t border-slate-100 pt-4">
          <input required maxLength={80} value={newSection} onChange={(e) => setNewSection(e.target.value)} placeholder="New section, e.g. Desserts" aria-label="New section name" className={`max-w-xs ${inputClass}`} />
          <Button type="submit" variant="secondary">Add section</Button>
        </form>
      )}
    </Card>
  );
}

interface GroupDraft {
  name: string;
  required: boolean;
  max: string;
  options: { name: string; price: string }[];
}

function ItemForm({ businessId, sections, sectionId, item, onDone }: { businessId: string; sections: MenuSection[]; sectionId: string; item?: MenuItem; onDone: () => void }) {
  const [name, setName] = useState(item?.name ?? "");
  const [description, setDescription] = useState(item?.description ?? "");
  const [price, setPrice] = useState(item ? toDollars(item.price_cents) : "");
  const [section, setSection] = useState(item?.section_id ?? sectionId);
  const [image, setImage] = useState(item?.image_url ?? null);
  const [tags, setTags] = useState<MenuTag[]>(item?.tags ?? []);
  const [groups, setGroups] = useState<GroupDraft[]>(
    (item?.choices ?? []).map((g) => ({ name: g.name, required: g.min > 0, max: String(g.max), options: g.options.map((o) => ({ name: o.name, price: o.price_cents ? toDollars(o.price_cents) : "" })) })),
  );
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  const setGroup = (i: number, change: Partial<GroupDraft>) => setGroups(groups.map((g, j) => (j === i ? { ...g, ...change } : g)));

  async function save(e: FormEvent) {
    e.preventDefault();
    const cents = toCents(price);
    if (cents === null) return setError("Enter a price like 14 or 13.50");
    const choices: ChoiceGroup[] = [];
    for (const g of groups) {
      const options = g.options.filter((o) => o.name.trim());
      if (!g.name.trim() || options.length === 0) continue;
      const priced = options.map((o) => ({ name: o.name.trim(), price_cents: o.price.trim() ? toCents(o.price) : 0 }));
      if (priced.some((o) => o.price_cents === null)) return setError(`Check the extra prices in ${g.name}`);
      const max = Math.max(1, Math.min(Number(g.max) || 1, options.length));
      choices.push({ name: g.name.trim(), min: g.required ? 1 : 0, max, options: priced as { name: string; price_cents: number }[] });
    }
    setBusy(true);
    setError(undefined);
    const body = { section_id: section, name, description, price_cents: cents, image_url: image, tags, choices, sold_out: item?.sold_out ?? false, position: item?.position ?? 0 };
    try {
      await api(`/businesses/${businessId}/menu/items${item ? `/${item.id}` : ""}`, { method: item ? "PUT" : "POST", body: JSON.stringify(body) });
      onDone();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  async function remove() {
    if (!item || !(await confirmAction(`Delete ${item.name}?`))) return;
    await api(`/businesses/${businessId}/menu/items/${item.id}`, { method: "DELETE" });
    onDone();
  }

  const label = "block text-sm font-medium text-slate-700";
  return (
    <form onSubmit={save} className="my-3 space-y-4 rounded-lg bg-slate-50 p-4 ring-1 ring-slate-200">
      <div className="grid gap-4 sm:grid-cols-[1fr_140px_180px]">
        <label className={label}>Dish<input required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} placeholder="Margherita" className={`mt-1 ${inputClass}`} /></label>
        <label className={label}>Price ($)<input required inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} className={`mt-1 ${inputClass}`} /></label>
        <label className={label}>
          Section
          <select value={section} onChange={(e) => setSection(e.target.value)} className={`mt-1 ${inputClass}`}>
            {sections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
      </div>
      <label className={label}>Description<input maxLength={1000} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Tomato, fior di latte, basil" className={`mt-1 ${inputClass}`} /></label>
      <div className="flex items-center gap-4">
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={image} alt="" className="size-16 rounded-lg object-cover" />
        ) : (
          <span className="size-16 rounded-lg bg-white ring-1 ring-slate-200" />
        )}
        <button type="button" onClick={() => file.current?.click()} className="text-sm font-semibold text-indigo-600">{image ? "Change photo" : "Add photo"}</button>
        {image && <button type="button" onClick={() => setImage(null)} className="text-sm text-slate-500">Remove</button>}
        <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          try {
            setImage(await uploadPhoto(businessId, f));
          } catch (err) {
            setError((err as Error).message);
          }
        }} />
      </div>
      <div>
        <p className={label}>Labels</p>
        <div className="mt-1 flex flex-wrap gap-2">
          {(Object.keys(TAG_LABELS) as MenuTag[]).map((t) => (
            <label key={t} className={`cursor-pointer rounded-full px-2.5 py-1 text-xs ring-1 ${tags.includes(t) ? "bg-slate-900 text-white ring-slate-900" : "bg-white ring-slate-300"}`}>
              <input type="checkbox" className="sr-only" checked={tags.includes(t)} onChange={(e) => setTags(e.target.checked ? [...tags, t] : tags.filter((x) => x !== t))} />
              {TAG_LABELS[t]}
            </label>
          ))}
        </div>
      </div>
      <div className="space-y-3">
        <p className={label}>Choices <span className="font-normal text-slate-500">(sizes, add-ons, sides…)</span></p>
        {groups.map((g, i) => (
          <div key={i} className="space-y-2 rounded-lg bg-white p-3 ring-1 ring-slate-200">
            <div className="flex flex-wrap items-center gap-3">
              <input required value={g.name} onChange={(e) => setGroup(i, { name: e.target.value })} placeholder="Size" aria-label="Choice name" className="w-40 rounded-md border-0 px-2 py-1 text-sm ring-1 ring-slate-300" />
              <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={g.required} onChange={(e) => setGroup(i, { required: e.target.checked })} /> Required</label>
              <label className="flex items-center gap-1.5 text-sm">Up to <input type="number" min={1} max={20} value={g.max} onChange={(e) => setGroup(i, { max: e.target.value })} className="w-14 rounded-md border-0 px-2 py-1 ring-1 ring-slate-300" /></label>
              <button type="button" onClick={() => setGroups(groups.filter((_, j) => j !== i))} className="ml-auto text-xs text-slate-400 hover:text-red-600">Remove</button>
            </div>
            {g.options.map((o, k) => (
              <div key={k} className="flex items-center gap-2">
                <input value={o.name} onChange={(e) => setGroup(i, { options: g.options.map((x, n) => (n === k ? { ...x, name: e.target.value } : x)) })} placeholder="Option" aria-label="Option" className="flex-1 rounded-md border-0 px-2 py-1 text-sm ring-1 ring-slate-300" />
                <span className="text-sm text-slate-400">+$</span>
                <input inputMode="decimal" value={o.price} onChange={(e) => setGroup(i, { options: g.options.map((x, n) => (n === k ? { ...x, price: e.target.value } : x)) })} placeholder="0" aria-label="Extra price" className="w-20 rounded-md border-0 px-2 py-1 text-sm ring-1 ring-slate-300" />
                <button type="button" onClick={() => setGroup(i, { options: g.options.filter((_, n) => n !== k) })} aria-label="Remove option" className="text-slate-400 hover:text-red-600">✕</button>
              </div>
            ))}
            <button type="button" onClick={() => setGroup(i, { options: [...g.options, { name: "", price: "" }] })} className="text-xs font-semibold text-indigo-600">+ Option</button>
          </div>
        ))}
        <button type="button" onClick={() => setGroups([...groups, { name: "", required: false, max: "1", options: [{ name: "", price: "" }, { name: "", price: "" }] }])} className="text-sm font-semibold text-indigo-600">+ Add a choice</button>
      </div>
      <ErrorNote>{error}</ErrorNote>
      <div className="flex gap-3">
        <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save dish"}</Button>
        <Button type="button" variant="secondary" onClick={onDone}>Cancel</Button>
        {item && <button type="button" onClick={remove} className="ml-auto text-sm text-slate-400 hover:text-red-600">Delete dish</button>}
      </div>
    </form>
  );
}
