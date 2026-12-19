/**
 * The Map block's settings: one address, or several locations (each a name and an address, in order) listed beside
 * the map with Directions; and the zoom.
 */
import type { DesignNode } from "@kiki-studio/schema";
import { useEditor } from "../context";
import { CheckField, NumberField, TextField } from "./fields";

type MapNode = Extract<DesignNode, { type: "map" }>;
type Place = NonNullable<MapNode["props"]["places"]>[number];
const MAX = 12;

export function MapFields({ node }: { node: MapNode }) {
  const setProps = useEditor((s) => s.setProps);
  const p = node.props;
  const set = (patch: Partial<MapNode["props"]>) => setProps(node.id, patch);
  const places = p.places ?? [];
  const many = places.length >= 2;
  const setPlaces = (next: Place[]) => set({ places: next.slice(0, MAX) });
  const change = (i: number, patch: Partial<Place>) => setPlaces(places.map((pl, j) => (j === i ? { ...pl, ...patch } : pl)));
  const move = (i: number, by: number) => { const l = [...places]; const j = i + by; if (j < 0 || j >= l.length) return; [l[i], l[j]] = [l[j]!, l[i]!]; setPlaces(l); };
  return (
    <>
      <CheckField label="Several locations (a list beside the map)" checked={many}
        onChange={(on) => on
          ? set({ places: [{ name: "Main location", address: p.address }, { name: "", address: "" }] })
          : set({ places: undefined, address: places.find((pl) => pl.address.trim())?.address ?? p.address })} />
      {many ? (
        <>
          <ol className="bs-steps-list">
            {places.map((pl, i) => (
              <li key={i}>
                <div className="bs-steps-head">
                  <span className="bs-steps-n" aria-hidden>{i + 1}</span>
                  <input className="bs-input" value={pl.name} placeholder="Name (like Downtown)" aria-label={`Location ${i + 1}: name`}
                    onChange={(e) => change(i, { name: e.target.value.slice(0, 80) })} />
                  <button type="button" className="bs-icon-btn" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move location ${i + 1} up`} title="Up">↑</button>
                  <button type="button" className="bs-icon-btn" disabled={i === places.length - 1} onClick={() => move(i, 1)} aria-label={`Move location ${i + 1} down`} title="Down">↓</button>
                  <button type="button" className="bs-icon-btn" disabled={places.length <= 2} onClick={() => setPlaces(places.filter((_, j) => j !== i))} aria-label={`Remove location ${i + 1}`} title="Remove">✕</button>
                </div>
                <input className="bs-input" value={pl.address} placeholder="Street address, city" aria-label={`Location ${i + 1}: address`}
                  aria-invalid={!pl.address.trim() || undefined} onChange={(e) => change(i, { address: e.target.value.slice(0, 300) })} />
              </li>
            ))}
          </ol>
          {places.length < MAX && <button type="button" className="bs-btn" onClick={() => setPlaces([...places, { name: "", address: "" }])}>＋ Add a location</button>}
          <p className="bs-hint">Visitors pick a location to see it on the map; each has a Directions link. The first one shows first.</p>
        </>
      ) : (
        <TextField label="Address" value={p.address} onChange={(address) => set({ address })} />
      )}
      <NumberField label="Zoom (3 = far, 20 = close)" min={3} max={20} value={p.zoom} onChange={(zoom) => set({ zoom: zoom ?? 15 })} />
    </>
  );
}
