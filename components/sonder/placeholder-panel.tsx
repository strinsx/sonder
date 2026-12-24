import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export function PlaceholderPanel({
  icon: Icon,
  title,
  description,
  children,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <Card className="mt-8 border border-border/80 bg-card shadow-none ring-0">
      <CardHeader className="gap-1.5">
        <span className="mb-2 grid size-10 place-items-center rounded-xl bg-primary/12 text-primary ring-1 ring-primary/15">
          <Icon aria-hidden="true" className="size-5" />
        </span>
        <CardTitle className="font-serif text-xl font-semibold tracking-tight">
          {title}
        </CardTitle>
        <CardDescription className="max-w-xl leading-relaxed">
          {description}
        </CardDescription>
      </CardHeader>
      {children ? <CardContent>{children}</CardContent> : null}
    </Card>
  );
}
