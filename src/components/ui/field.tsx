import type { ReactNode } from "react";

export const CONTROL_CLASS =
  "w-full rounded-card border border-border bg-white px-3 py-2.5 text-body disabled:opacity-50";

type FieldProps = { label: string; children: ReactNode };

/** Labels the one control inside it. */
export function Field({ label, children }: FieldProps) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-bold text-heading">{label}</span>
      {children}
    </label>
  );
}
