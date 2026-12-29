import type { ReactNode } from "react";

const TONES = {
  good: "border-good bg-good text-dark-text",
  warning: "border-alert bg-warning-tint text-alert",
  bad: "border-alert bg-alert text-dark-text",
  neutral: "border-blue-silver bg-blue-silver-tint text-navy",
} as const;

export type TagTone = keyof typeof TONES;

type TagProps = { tone: TagTone; children: ReactNode };

export function Tag({ tone, children }: TagProps) {
  return (
    <span className={`inline-block whitespace-nowrap rounded-tag border px-2 text-xs/5 font-bold ${TONES[tone]}`}>
      {children}
    </span>
  );
}
