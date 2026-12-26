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
  value?: ReactNode;
  children: ReactNode;
}) {
  const headingId = `settings-section-${number}`;

  return (
    <section
      data-testid="settings-section"
      data-section-number={number}
      aria-labelledby={headingId}
      className="mt-8 border-t border-border pt-7"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span
            aria-hidden="true"
            className="mt-0.5 font-mono text-[11px] text-primary"
          >
            {number}
          </span>
          <div className="min-w-0">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
              {kicker}
            </p>
            <h2
              id={headingId}
              className="mt-1 font-serif text-xl font-semibold tracking-tight text-foreground"
            >
              {title}
            </h2>
            <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-muted-foreground">
              {description}
            </p>
          </div>
        </div>
        {value ? (
          <span
            data-testid="settings-section-value"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-1 text-[10px] font-medium text-muted-foreground"
          >
            {value}
          </span>
        ) : null}
      </div>
      <div className="mt-5">{children}</div>
    </section>
  );
}
