import type { ReactNode } from "react";

type CardProps = { title: string; action?: ReactNode; children: ReactNode };

export function Card({ title, action, children }: CardProps) {
  return (
    <section className="min-w-0 rounded-card border border-border bg-card p-4 sm:p-6">
      <div className="mb-4 flex items-center justify-between gap-4">
        <h2 className="font-display text-h2 font-semibold text-heading">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}
