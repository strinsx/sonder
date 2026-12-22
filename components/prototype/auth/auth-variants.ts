export const AUTH_VARIANTS = [
  { key: "A", name: "Signup 05" },
  { key: "B", name: "Split studio" },
  { key: "C", name: "Deck sheet" },
] as const

export type AuthVariantKey = (typeof AUTH_VARIANTS)[number]["key"]

export function normalizeAuthVariant(
  value: string | string[] | undefined
): AuthVariantKey {
  const candidate = Array.isArray(value) ? value[0] : value
  const match = AUTH_VARIANTS.find(
    (variant) => variant.key.toLowerCase() === candidate?.toLowerCase()
  )
  return match?.key ?? "A"
}
