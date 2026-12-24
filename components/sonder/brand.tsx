import Image from "next/image";
import Link from "next/link";

import { cn } from "@/lib/utils";

export function SonderMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative inline-flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full",
        className,
      )}
    >
      <Image
        src="/sonder.png"
        alt=""
        width={56}
        height={56}
        className="size-12 max-w-none object-cover"
        priority
      />
    </span>
  );
}

export function BrandLink({ className }: { className?: string }) {
  return (
    <Link
      href="/today"
      aria-label="Sonder — Today"
      className={cn(
        "inline-flex items-center gap-2.5 rounded-lg outline-none transition-opacity hover:opacity-85 focus-visible:ring-3 focus-visible:ring-ring/50",
        className,
      )}
    >
      <SonderMark />
      <span className="font-serif text-xl font-semibold tracking-tight text-foreground">
        Sonder
      </span>
    </Link>
  );
}
