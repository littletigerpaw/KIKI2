import { useEffect, useRef, useState } from "react";
import { useEditor } from "../context";

/** The editor's own confirm/message box (some apps' browsers block window.confirm and alert). */
export function Dialog() {
  const dialog = useEditor((s) => s.dialog);
  const close = useEditor((s) => s.showDialog);
  const ok = useRef<HTMLButtonElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState("");

  useEffect(() => {
    if (!dialog) return;
    setValue(dialog.input ?? "");
    if (dialog.input !== undefined) setTimeout(() => field.current?.select(), 0);
    else ok.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dialog, close]);

  if (!dialog) return null;
  const confirm = () => {
    if (dialog.input !== undefined && !value.trim()) return;
    close(null);
    dialog.onOk?.(value.trim());
  };
  return (
    <div className="bs-modal-backdrop" onClick={() => close(null)}>
      <div className="bs-dialog" role="alertdialog" aria-modal="true" aria-label="Message" onClick={(e) => e.stopPropagation()}>
        <p className="bs-dialog-text">{dialog.message}</p>
        {dialog.input !== undefined && (
          <input ref={field} className="bs-input" value={value} onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && confirm()} aria-label={dialog.message} />
        )}
        <div className="bs-dialog-actions">
          {dialog.onOk && <button type="button" className="bs-btn" onClick={() => close(null)}>Cancel</button>}
          <button ref={ok} type="button" className={`bs-btn ${dialog.danger ? "is-danger" : "is-primary"}`} onClick={confirm}>
            {dialog.okLabel ?? "OK"}
          </button>
        </div>
      </div>
    </div>
  );
}
