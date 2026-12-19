/**
 * Forms in steps, and questions asked only when they apply. A "step" item starts the next step (its label is the
 * step's title); a question's showIf names another question and the answer that brings it up.
 */
import type { FormField } from "./schema";

export interface FormStep { title: string; fields: FormField[] }

/** The form's steps (one untitled step when it has no step items). Empty steps are dropped. */
export function formSteps(fields: FormField[]): FormStep[] {
  const steps: FormStep[] = [{ title: "", fields: [] }];
  for (const f of fields) {
    if (f.type === "step") steps.push({ title: f.label, fields: [] });
    else steps[steps.length - 1]!.fields.push(f);
  }
  return steps.filter((s) => s.fields.length > 0);
}

/** The answers that can bring up another question: a choice's options, or "Yes" for a tick box. */
export function triggerAnswers(f: FormField): string[] {
  if (f.type === "choice" || f.type === "multi") return f.options ?? [];
  if (f.type === "checkbox") return ["Yes"];
  return [];
}

/** Questions that another can depend on: the choices and tick boxes asked before it. */
export function conditionSources(fields: FormField[], index: number): FormField[] {
  return fields.slice(0, index).filter((f) => triggerAnswers(f).length > 0);
}

/** Whether a question is asked, given the answers so far (and whether what it depends on is asked). */
export function isAsked(fields: FormField[], f: FormField, answers: Record<string, string>, seen = new Set<string>()): boolean {
  if (!f.showIf) return true;
  if (seen.has(f.id)) return false; // a loop: never asked
  const src = fields.find((x) => x.id === f.showIf!.field);
  if (!src) return true; // what it depended on is gone: always asked
  const answer = answers[src.id] ?? "";
  const hit = src.type === "multi" ? answer.split(", ").includes(f.showIf.equals) : answer === f.showIf.equals;
  return hit && isAsked(fields, src, answers, new Set([...seen, f.id]));
}

/** Cleans a form's questions: conditions on questions that are gone, after it, or no longer offer that answer are removed. */
export function tidyFormFields(fields: FormField[]): FormField[] {
  return fields.map((f, i) => {
    if (!f.showIf) return f;
    const src = fields.findIndex((x) => x.id === f.showIf!.field);
    const ok = src >= 0 && src < i && triggerAnswers(fields[src]!).includes(f.showIf.equals) && f.type !== "step";
    if (ok) return f;
    const { showIf: _drop, ...rest } = f;
    return rest as FormField;
  });
}
