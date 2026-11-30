/**
 * Shared UI building blocks.
 *
 * Styling is adapted from the Tailwind Plus "Radiant" template (plus-grid
 * lines, rounded-full buttons, soft gradient hero), recolored with the
 * TAMIU maroon and gold palette defined in app/globals.css.
 *
 * These are plain server components with no extra dependencies.
 */

import Link from "next/link";
import type { ComponentPropsWithoutRef, ReactNode } from "react";

function cx(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(" ");
}

/* ------------------------------------------------------------------ */
/* Layout                                                              */
/* ------------------------------------------------------------------ */

export function Container({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cx(className, "px-6 lg:px-8")}>
      <div className="mx-auto max-w-2xl lg:max-w-7xl">{children}</div>
    </div>
  );
}

export function Gradient({ className }: { className?: string }) {
  return (
    <div
      className={cx(
        className,
        "bg-linear-115 from-gold-100 from-15% via-gold via-55% to-maroon sm:bg-linear-145"
      )}
    />
  );
}

export function GradientBackground() {
  return (
    <div className="relative mx-auto max-w-7xl">
      <div
        className={cx(
          "absolute -top-44 -right-60 h-60 w-xl transform-gpu md:right-0",
          "bg-linear-115 from-gold-100 from-20% via-gold via-60% to-maroon",
          "rotate-[-10deg] rounded-full blur-3xl"
        )}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Header/footer rows (the old Radiant "plus grid", now without the    */
/* thin lines and "+" marks)                                           */
/* ------------------------------------------------------------------ */

export function PlusGridRow({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return <div className={cx(className, "relative isolate pt-2 last:pb-2")}>{children}</div>;
}

export function PlusGridItem({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return <div className={cx(className, "relative")}>{children}</div>;
}

/* ------------------------------------------------------------------ */
/* Branding (Navbar and PageShell live in components/layout.tsx)       */
/* ------------------------------------------------------------------ */

export function Logo() {
  return (
    <span className="flex items-center gap-3">
      <span className="flex size-9 items-center justify-center rounded-lg bg-maroon text-sm font-semibold text-gold-100 shadow-md ring-1 ring-gold/40">
        FA
      </span>
      <span className="text-base/5 font-semibold tracking-tight text-gray-950">
        Faculty Allocation
        <span className="block text-xs/4 font-medium text-gray-950/60">
          Office management
        </span>
      </span>
    </span>
  );
}

export function Footer() {
  return (
    <footer className="mt-auto">
      <Container>
        <PlusGridRow className="flex flex-col justify-between gap-2 sm:flex-row">
          <PlusGridItem className="py-3">
            <p className="text-sm/6 text-gray-950">
              &copy; {new Date().getFullYear()} Faculty Allocation System
            </p>
          </PlusGridItem>
          <PlusGridItem className="py-3">
            <p className="text-sm/6 text-gray-950/60">Texas A&amp;M International University</p>
          </PlusGridItem>
        </PlusGridRow>
        <div className="h-10" />
      </Container>
    </footer>
  );
}

/* ------------------------------------------------------------------ */
/* Typography                                                          */
/* ------------------------------------------------------------------ */

export function Subheading({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <p
      className={cx(
        className,
        "font-mono text-xs/5 font-semibold tracking-widest text-maroon uppercase"
      )}
    >
      {children}
    </p>
  );
}

export function SectionHeading({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h2 className="text-2xl font-medium tracking-tight text-gray-950 sm:text-3xl">
          {title}
        </h2>
        {description && <p className="mt-1 text-sm/6 text-gray-600">{description}</p>}
      </div>
      {actions && <div className="flex gap-3">{actions}</div>}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Buttons                                                             */
/* ------------------------------------------------------------------ */

export const buttonVariants = {
  primary: cx(
    "inline-flex items-center justify-center px-4 py-[calc(--spacing(2)-1px)]",
    "rounded-full border border-transparent bg-maroon shadow-md",
    "text-base font-medium whitespace-nowrap text-white",
    "hover:bg-maroon-800 disabled:opacity-40"
  ),
  secondary: cx(
    "relative inline-flex items-center justify-center px-4 py-[calc(--spacing(2)-1px)]",
    "rounded-full border border-transparent bg-gold shadow-md ring-1 ring-gold-600/30",
    "after:absolute after:inset-0 after:rounded-full after:shadow-[inset_0_0_2px_1px_#ffffff4d]",
    "text-base font-medium whitespace-nowrap text-gray-950",
    "hover:bg-gold-600 hover:text-white disabled:opacity-40"
  ),
  outline: cx(
    "inline-flex items-center justify-center px-3 py-[calc(--spacing(1.5)-1px)]",
    "rounded-lg border border-transparent bg-white shadow-sm ring-1 ring-black/10",
    "text-sm font-medium whitespace-nowrap text-gray-950",
    "hover:bg-gray-50 disabled:opacity-40"
  ),
  danger: cx(
    "inline-flex items-center justify-center px-3 py-[calc(--spacing(1.5)-1px)]",
    "rounded-lg border border-transparent bg-white shadow-sm ring-1 ring-maroon/25",
    "text-sm font-medium whitespace-nowrap text-maroon",
    "hover:bg-maroon-50 disabled:opacity-40"
  ),
};

type ButtonVariant = keyof typeof buttonVariants;

/** For plain <a> elements (e.g. file downloads) that should look like buttons. */
export const outlineButtonClass = buttonVariants.outline;

export function Button({
  variant = "primary",
  className,
  ...props
}: { variant?: ButtonVariant } & ComponentPropsWithoutRef<"button">) {
  return <button {...props} className={cx(buttonVariants[variant], className)} />;
}

export function ButtonLink({
  variant = "primary",
  className,
  ...props
}: { variant?: ButtonVariant } & ComponentPropsWithoutRef<typeof Link>) {
  return <Link {...props} className={cx(buttonVariants[variant], className)} />;
}

/* ------------------------------------------------------------------ */
/* Surfaces                                                            */
/* ------------------------------------------------------------------ */

export function Card({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cx(className, "rounded-xl bg-white shadow-md ring-1 ring-black/5")}>
      {children}
    </div>
  );
}

export function StatCard({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: number | string;
  hint?: string;
  /** Colors the whole card (e.g. yellow = pending, green = approved). */
  tone?: "yellow" | "green";
}) {
  const box =
    tone === "yellow"
      ? "bg-amber-100 ring-amber-400/60"
      : tone === "green"
        ? "bg-emerald-100 ring-emerald-500/50"
        : "";
  const bar =
    tone === "yellow" ? "bg-amber-400" : tone === "green" ? "bg-emerald-500" : "bg-linear-to-r from-gold to-maroon";
  return (
    <div className={cx("relative overflow-hidden rounded-xl p-6 shadow-md ring-1", box || "bg-white ring-black/5")}>
      <div className={cx("absolute inset-x-0 top-0 h-1", bar)} />
      <p className="font-mono text-xs/5 font-semibold tracking-widest text-gray-600 uppercase">
        {label}
      </p>
      <p className="mt-3 text-4xl font-medium tracking-tight text-gray-950">{value}</p>
      {hint && <p className="mt-1 text-sm/6 text-gray-700">{hint}</p>}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="rounded-xl bg-gray-50 px-6 py-12 text-center ring-1 ring-black/5">
      <p className="text-base/6 font-medium text-gray-950">{title}</p>
      {description && <p className="mt-1 text-sm/6 text-gray-600">{description}</p>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}

const badgeTones = {
  maroon: "bg-maroon-50 text-maroon ring-maroon/15",
  gold: "bg-gold-100 text-gold-700 ring-gold-600/25",
  green: "bg-emerald-100 text-emerald-800 ring-emerald-600/25",
  yellow: "bg-amber-100 text-amber-800 ring-amber-500/30",
  gray: "bg-gray-100 text-gray-700 ring-black/10",
};

export function Badge({
  tone = "gray",
  children,
}: {
  tone?: keyof typeof badgeTones;
  children: ReactNode;
}) {
  return (
    <span
      className={cx(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs/5 font-medium ring-1 ring-inset",
        badgeTones[tone]
      )}
    >
      {children}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Forms (input styling from Radiant's login page)                     */
/* ------------------------------------------------------------------ */

export const inputClass = cx(
  "block w-full rounded-lg border border-transparent bg-white shadow-sm ring-1 ring-black/10",
  "px-[calc(--spacing(2.5)-1px)] py-[calc(--spacing(2)-1px)] text-base/6 sm:text-sm/6",
  "focus:outline-2 focus:-outline-offset-1 focus:outline-maroon"
);

export const selectClass = cx(inputClass, "pr-8");

export function Field({
  label,
  htmlFor,
  hint,
  children,
}: {
  label: string;
  htmlFor: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-2">
      <label htmlFor={htmlFor} className="block text-sm/5 font-medium text-gray-950">
        {label}
      </label>
      {children}
      {hint && <p className="text-xs/5 text-gray-500">{hint}</p>}
    </div>
  );
}

/**
 * Centered form card used by the "add" pages.
 */
export function FormCard({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <Card className="mx-auto w-full max-w-xl">
      <div className="p-7 sm:p-10">
        <h2 className="text-base/6 font-medium text-gray-950">{title}</h2>
        {description && <p className="mt-1 text-sm/5 text-gray-600">{description}</p>}
        <div className="mt-8">{children}</div>
      </div>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Display helpers                                                     */
/* ------------------------------------------------------------------ */

/** Turns enum values like "TENURE_TRACK" into "Tenure Track". */
export function formatEnum(value: string | null | undefined) {
  if (!value) return "—";
  return value
    .toLowerCase()
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}
