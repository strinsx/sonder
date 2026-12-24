import type { ReactNode } from "react";

export function SettingsSection({
  number,
  kicker,
  title,
  description,
  value,
  children,
}: {
  number: string;
  kicker: string;
  title: string;
  description: string;
  value?: string;
  children: ReactNode;
}) {
  return (
    <section className="mt-8 border-t border-border pt-7">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="mt-0.5 font-mono text-[11px] text-primary">
            {number}
          </span>
          <div className="min-w-0">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
              {kicker}
            </p>
            <h2 className="mt-1 font-serif text-xl font-semibold tracking-tight text-foreground">
              {title}
            </h2>
            <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-muted-foreground">
              {description}
            </p>
          </div>
        </div>
        {value ? (
          <span className="inline-flex shrink-0 items-center rounded-full border border-border bg-card px-2.5 py-1 text-[10px] font-medium text-muted-foreground">
            {value}
          </span>
        ) : null}
      </div>
      <div className="mt-5">{children}</div>
    </section>
  );
}
