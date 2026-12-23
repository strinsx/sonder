import { Suspense } from "react";
import OnboardingPrototype from "./_components/onboarding-prototype";

// Prototype: three onboarding user-flow variants, switchable via ?variant=A|B|C.
// Variant B also owns a chained settings prototype: ?variant=B&settings=A|B|C.
// Sub-shape B (throwaway top-level route) because onboarding has no real page yet.

type OnboardingPrototypePageProps = {
  searchParams: Promise<{
    variant?: string | string[];
    settings?: string | string[];
  }>;
};

export default function OnboardingPrototypePage({
  searchParams,
}: OnboardingPrototypePageProps) {
  return (
    <Suspense fallback={<PrototypeLoading />}>
      <PrototypeFromSearchParams searchParams={searchParams} />
    </Suspense>
  );
}

async function PrototypeFromSearchParams({
  searchParams,
}: OnboardingPrototypePageProps) {
  const { variant, settings } = await searchParams;
  const resolved = Array.isArray(variant) ? variant[0] : variant;
  const resolvedSettings = Array.isArray(settings) ? settings[0] : settings;
  return (
    <OnboardingPrototype variant={resolved} settings={resolvedSettings} />
  );
}

function PrototypeLoading() {
  return (
    <div className="grid min-h-dvh place-items-center bg-[#141118] text-xs text-white/50">
      Loading onboarding prototype…
    </div>
  );
}
