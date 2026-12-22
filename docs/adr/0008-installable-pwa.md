# Installable PWA with soft install prompt

Sonder ships as an installable PWA that also works in the browser; after onboarding it softly prompts the creator to install, and push notification permission is requested once installed where the platform requires it (notably iOS). Server-authoritative actions (locking, publishing, rejecting, skipping) require connectivity, and the UI shows an explicit offline state rather than pretending they succeeded. We rejected gating onboarding behind installation (drop-off before the first deck) and a browser-only v1 (breaks push on iOS and the PWA premise).
