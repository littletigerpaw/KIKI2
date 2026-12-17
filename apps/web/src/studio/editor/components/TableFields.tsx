/**
 * The Table block's settings: a grid of cells to type in (add, remove and move rows and columns), pasting from a
 * spreadsheet, ready-made starts (opening hours, price list…), headers, look, prices on the right and today's row.
 */
import { useState } from "react";
import { TABLE_STARTS, type DesignNode } from "@kiki-studio/schema";
import { useEditor } from "../context";
import { CheckField, SelectField, TextField } from "./fields";

type TableNode = Extract<DesignNode, { type: "table" }>;
const MAX_ROWS = 60, MAX_COLS = 8;

/** Rows from text copied out of a spreadsheet (tabs between cells) or typed with | or ; between cells. */
export function parseTable(text: string): string[][] {
  const lines = text.replace(/\r/g, "").split("\n").filter((l) => l.trim());
  const sep = lines.some((l) => l.includes("\t")) ? "\t" : lines.some((l) => l.includes("|")) ? "|" : lines.some((l) => l.includes(";")) ? ";" : ",";
  return lines.slice(0, MAX_ROWS).map((l) => l.split(sep).slice(0, MAX_COLS).map((c) => c.trim().slice(0, 300)));
}

export function TableFields({ node }: { node: TableNode }) {
  const setProps = useEditor((s) => s.setProps);
  const showDialog = useEditor((s) => s.showDialog);
  const p = node.props;
  const cols = Math.max(1, ...p.rows.map((r) => r.length));
  const rows = p.rows.map((r) => [...r, ...Array(cols - r.length).fill("")] as string[]);
  const set = (patch: Partial<TableNode["props"]>) => setProps(node.id, patch);
  const setRows = (next: string[][]) => set({ rows: next.length ? next : [[""]] });
  const [paste, setPaste] = useState<string | null>(null);

  const cellAt = (i: number, j: number, v: string) => setRows(rows.map((r, a) => (a === i ? r.map((c, b) => (b === j ? v.slice(0, 300) : c)) : r)));
  const moveRow = (i: number, d: -1 | 1) => {
    const t = i + d;
    if (t < 0 || t >= rows.length) return;
    const next = [...rows];
    [next[i], next[t]] = [next[t]!, next[i]!];
    setRows(next);
  };

  return (
    <>
      <div className="bs-row" style={{ flexWrap: "wrap" }}>
        {TABLE_STARTS.map((t) => (
          <button key={t.id} type="button" className="bs-btn" title={`Start from: ${t.label} (replaces this table's cells)`}
            onClick={() => showDialog({ message: `Replace this table's cells with a ready-made ${t.label.toLowerCase()}? (Undo brings them back.)`, okLabel: "Replace",
              onOk: () => set({ rows: t.rows.map((r) => [...r]), caption: t.caption, headerRow: t.headerRow, headerCol: t.headerCol, today: t.today, alignLast: t.alignLast }) })}>
            {t.label}
          </button>
        ))}
      </div>
      <div className="bs-table-edit" role="group" aria-label="Table cells">
        <table>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                {r.map((c, j) => (
                  <td key={j}>
                    <input value={c} aria-label={`Row ${i + 1}, column ${j + 1}`} className={(p.headerRow && i === 0) || (p.headerCol && j === 0) ? "is-head" : undefined}
                      onChange={(e) => cellAt(i, j, e.target.value)} />
                  </td>
                ))}
                <td className="bs-table-rowtools">
                  <button type="button" className="bs-link" title="Move this row up" aria-label={`Move row ${i + 1} up`} disabled={i === 0} onClick={() => moveRow(i, -1)}>↑</button>
                  <button type="button" className="bs-link" title="Move this row down" aria-label={`Move row ${i + 1} down`} disabled={i === rows.length - 1} onClick={() => moveRow(i, 1)}>↓</button>
                  <button type="button" className="bs-link" title="Remove this row" aria-label={`Remove row ${i + 1}`} disabled={rows.length === 1} onClick={() => setRows(rows.filter((_, a) => a !== i))}>✕</button>
                </td>
              </tr>
            ))}
            <tr>
              {Array.from({ length: cols }, (_, j) => (
                <td key={j} className="bs-table-coltools">
                  <button type="button" className="bs-link" title="Remove this column" aria-label={`Remove column ${j + 1}`} disabled={cols === 1} onClick={() => setRows(rows.map((r) => r.filter((_, b) => b !== j)))}>✕</button>
                </td>
              ))}
              <td />
            </tr>
          </tbody>
        </table>
      </div>
      <div className="bs-row">
        <button type="button" className="bs-btn" disabled={rows.length >= MAX_ROWS} onClick={() => setRows([...rows, Array(cols).fill("")])}>＋ Row</button>
        <button type="button" className="bs-btn" disabled={cols >= MAX_COLS} onClick={() => setRows(rows.map((r) => [...r, ""]))}>＋ Column</button>
        <button type="button" className="bs-btn" onClick={() => setPaste(paste === null ? "" : null)}>📋 Paste from a spreadsheet</button>
      </div>
      {paste !== null && (
        <>
          <TextField label="Copy cells in Excel, Google Sheets or Numbers and paste them here" multiline value={paste} onChange={setPaste} />
          <div className="bs-row">
            <button type="button" className="bs-btn is-primary" disabled={!paste.trim()} onClick={() => { setRows(parseTable(paste)); setPaste(null); }}>Use these cells</button>
            <button type="button" className="bs-btn" onClick={() => setPaste(null)}>Cancel</button>
          </div>
        </>
      )}
      <TextField label="What the table is (read out by screen readers)" value={p.caption ?? ""} onChange={(caption) => set({ caption: caption.slice(0, 200) || undefined })} />
      <CheckField label="Show it as a title above the table" checked={!!p.showCaption} onChange={(showCaption) => set({ showCaption: showCaption || undefined })} />
      <CheckField label="First row is headings" checked={!!p.headerRow} onChange={(headerRow) => set({ headerRow: headerRow || undefined })} />
      <CheckField label="First column is headings" checked={!!p.headerCol} onChange={(headerCol) => set({ headerCol: headerCol || undefined })} />
      <CheckField label="Last column on the right (prices, times)" checked={!!p.alignLast} onChange={(alignLast) => set({ alignLast: alignLast || undefined })} />
      <CheckField label="Highlight today's row (opening hours, timetables)" checked={!!p.today} onChange={(today) => set({ today: today || undefined })} />
      {p.today && <p className="bs-hint">Rows whose first cell names a day (Monday, Tue, Mon – Fri…) light up on that day, for visitors, in their language. See it in Preview.</p>}
      <SelectField label="Look" value={p.look}
        options={[{ value: "lines", label: "Lines between rows" }, { value: "striped", label: "Striped rows" }, { value: "boxed", label: "Boxes around cells" }, { value: "plain", label: "Plain" }]}
        onChange={(look) => set({ look })} />
      <p className="bs-hint">On phones, a wide table scrolls sideways instead of squashing.</p>
    </>
  );
}
