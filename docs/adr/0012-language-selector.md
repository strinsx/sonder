# Onboarding language defaults to matching answers

Onboarding includes an explicit language selector that defaults to "Match my answers", in which generated content directions and idea cards are written in the dominant language of the creator's onboarding answers; the creator can override it with a specific language. The choice applies to directions, cards, replacement ideas, and future decks. We rejected auto-detection with no override (misreads mixed-language answers), English-only (excludes non-English creators), and bilingual mixing (extra prompt complexity for v1).
