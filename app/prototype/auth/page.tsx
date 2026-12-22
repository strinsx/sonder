// PROTOTYPE - throwaway UI, not production.
// Question: what should Sonder's Google-only signup feel like, using shadcn
// signup-05 as the starting point? Three variants on /prototype/auth,
// switchable via ?variant=A|B|C (left/right arrow keys also cycle).

import { Suspense } from "react"

import { AuthPrototype } from "@/components/prototype/auth/auth-prototype"
import { normalizeAuthVariant } from "@/components/prototype/auth/auth-variants"

type AuthPrototypePageProps = {
  searchParams: Promise<{ variant?: string | string[] }>
}

export default function AuthPrototypePage({
  searchParams,
}: AuthPrototypePageProps) {
  return (
    <Suspense
      fallback={<div aria-hidden="true" className="min-h-svh bg-background" />}
    >
      <AuthPrototypeFromSearchParams searchParams={searchParams} />
    </Suspense>
  )
}

async function AuthPrototypeFromSearchParams({
  searchParams,
}: AuthPrototypePageProps) {
  const { variant } = await searchParams

  return <AuthPrototype variant={normalizeAuthVariant(variant)} />
}
