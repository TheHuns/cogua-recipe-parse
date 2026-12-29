import type { ComponentProps } from "react";

const BASE =
  "cursor-pointer rounded-card text-button font-bold transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-50";

const VARIANTS = {
  primary:
    "border border-cta-border bg-cta px-6 py-3.5 text-cta-text enabled:hover:bg-cta-hover enabled:active:bg-cta-pressed",
  outline:
    "border-[1.5px] border-navy px-6 py-3.5 text-navy enabled:hover:bg-blue-silver-tint",
  text: "text-navy underline underline-offset-4 enabled:hover:text-heading",
} as const;

type ButtonProps = Omit<ComponentProps<"button">, "className"> & { variant?: keyof typeof VARIANTS };

export function Button({ variant = "primary", type = "button", ...props }: ButtonProps) {
  return <button type={type} className={`${BASE} ${VARIANTS[variant]}`} {...props} />;
}
