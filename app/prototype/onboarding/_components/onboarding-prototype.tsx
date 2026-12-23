"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { PrototypeSwitcher } from "@/components/prototype/prototype-switcher";
import { VariantGuidedSteps } from "./variant-guided-steps";
import { VariantLivingBrief } from "./variant-living-brief";
import { VariantCoachChat } from "./variant-coach-chat";
import {
  SETTINGS_VARIANTS,
  normalizeSettingsVariant,
  type SettingsVariantKey,
} from "./settings-variants";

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
  settings: initialSettings,
}: {
  variant?: string;
  settings?: string;
}) {
  const router = useRouter();
  const normalized = normalizeVariant(initialVariant);
  const normalizedSettings =
    normalized === "B" ? normalizeSettingsVariant(initialSettings) : null;
  const [active, setActive] = useState<VariantKey>(normalized);
  const [lastProp, setLastProp] = useState<VariantKey>(normalized);
  const [settingsVariant, setSettingsVariant] =
    useState<SettingsVariantKey | null>(normalizedSettings);
  const [lastSettingsProp, setLastSettingsProp] =
    useState<SettingsVariantKey | null>(normalizedSettings);

  // Keep local state in sync if the URL changes through back/forward or reload.
  if (normalized !== lastProp) {
    setLastProp(normalized);
    setActive(normalized);
  }
  if (normalizedSettings !== lastSettingsProp) {
    setLastSettingsProp(normalizedSettings);
    setSettingsVariant(normalizedSettings);
  }

  const inSettings = active === "B" && settingsVariant !== null;

  // Entering Settings from B's workspace starts the settings chain at A.
  // Clear it again when leaving the Settings tab so B's normal chain resumes.
  const openSettings = useCallback(() => {
    setSettingsVariant("A");
    router.replace("/prototype/onboarding?variant=B&settings=A", {
      scroll: false,
    });
  }, [router]);

  const leaveSettings = useCallback(() => {
    setSettingsVariant(null);
    router.replace("/prototype/onboarding?variant=B", { scroll: false });
  }, [router]);

  const cycle = useCallback(
    (direction: -1 | 1) => {
      if (active === "B" && settingsVariant !== null) {
        const index = SETTINGS_VARIANTS.findIndex(
          (variant) => variant.key === settingsVariant,
        );
        const nextIndex =
          (index + direction + SETTINGS_VARIANTS.length) %
          SETTINGS_VARIANTS.length;
        const next = SETTINGS_VARIANTS[nextIndex].key;
        setSettingsVariant(next);
        router.replace(`/prototype/onboarding?variant=B&settings=${next}`, {
          scroll: false,
        });
        return;
      }

      const index = VARIANTS.findIndex((variant) => variant.key === active);
      const nextIndex = (index + direction + VARIANTS.length) % VARIANTS.length;
      const next = VARIANTS[nextIndex].key;
      setActive(next);
      router.replace(`/prototype/onboarding?variant=${next}`, {
        scroll: false,
      });
    },
    [active, router, settingsVariant],
  );

  return (
    <>
      {active === "A" && <VariantGuidedSteps />}
      {active === "B" && (
        <VariantLivingBrief
          settingsVariant={settingsVariant}
          onOpenSettings={openSettings}
          onLeaveSettings={leaveSettings}
        />
      )}
      {active === "C" && <VariantCoachChat />}
      <PrototypeSwitcher
        variants={inSettings ? SETTINGS_VARIANTS : VARIANTS}
        current={inSettings && settingsVariant ? settingsVariant : active}
        onCycle={cycle}
        eyebrow={inSettings ? "Settings prototype" : undefined}
      />
    </>
  );
}
