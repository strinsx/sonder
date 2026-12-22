"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { PrototypeSwitcher } from "@/components/prototype/prototype-switcher";
import { VariantGuidedSteps } from "./variant-guided-steps";
import { VariantLivingBrief } from "./variant-living-brief";
import { VariantCoachChat } from "./variant-coach-chat";

const VARIANTS = [
  { key: "A", name: "Guided steps" },
  { key: "B", name: "Living brief" },
  { key: "C", name: "Coach chat" },
] as const;

type VariantKey = (typeof VARIANTS)[number]["key"];

function normalizeVariant(value: string | null | undefined): VariantKey {
  const upper = value?.trim().toUpperCase();
  return upper === "B" || upper === "C" ? upper : "A";
}

export default function OnboardingPrototype({
  variant: initialVariant,
}: {
  variant?: string;
}) {
  const router = useRouter();
  const normalized = normalizeVariant(initialVariant);
  const [active, setActive] = useState<VariantKey>(normalized);
  const [lastProp, setLastProp] = useState<VariantKey>(normalized);

  // Keep local state in sync if the URL changes through back/forward or reload.
  if (normalized !== lastProp) {
    setLastProp(normalized);
    setActive(normalized);
  }

  const cycle = useCallback(
    (direction: -1 | 1) => {
      const index = VARIANTS.findIndex((variant) => variant.key === active);
      const nextIndex = (index + direction + VARIANTS.length) % VARIANTS.length;
      const next = VARIANTS[nextIndex].key;
      setActive(next);
      router.replace(`/prototype/onboarding?variant=${next}`, {
        scroll: false,
      });
    },
    [active, router],
  );

  return (
    <>
      {active === "A" && <VariantGuidedSteps />}
      {active === "B" && <VariantLivingBrief />}
      {active === "C" && <VariantCoachChat />}
      <PrototypeSwitcher
        variants={VARIANTS}
        current={active}
        onCycle={cycle}
      />
    </>
  );
}
