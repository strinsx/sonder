import { AuthPrototypeSwitcher } from "./auth-switcher"
import type { AuthVariantKey } from "./auth-variants"
import { DeckSheetVariant } from "./variant-c-deck-sheet"
import { SplitStudioVariant } from "./variant-b-split-studio"
import { Signup05Variant } from "./variant-a-signup-05"

export function AuthPrototype({ variant }: { variant: AuthVariantKey }) {
  return (
    <>
      {variant === "A" && <Signup05Variant />}
      {variant === "B" && <SplitStudioVariant />}
      {variant === "C" && <DeckSheetVariant />}
      <AuthPrototypeSwitcher current={variant} />
    </>
  )
}
