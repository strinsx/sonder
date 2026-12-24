export const INSTALL_DISMISSED_STORAGE_KEY =
  "sonder:install-prompt-dismissed";
export const INSTALL_WELCOME_QUERY_PARAM = "welcome";
export const INSTALL_WELCOME_QUERY_VALUE = "1";

export type InstallPlatform = "ios" | "android" | "desktop";

export type InstallGuidance = {
  summary: string;
  steps: string[];
};

export function detectInstallPlatform(
  userAgent: string,
  maxTouchPoints = 0,
): InstallPlatform {
  const ua = userAgent.toLowerCase();
  if (
    /iphone|ipad|ipod/.test(ua) ||
    (/macintosh/.test(ua) && maxTouchPoints > 1)
  ) {
    return "ios";
  }
  if (/android/.test(ua)) {
    return "android";
  }
  return "desktop";
}

export function getInstallGuidance(platform: InstallPlatform): InstallGuidance {
  switch (platform) {
    case "ios":
      return {
        summary:
          "In Safari, tap Share, then choose Add to Home Screen.",
        steps: [
          "Open Sonder in Safari.",
          "Tap the Share button in the browser toolbar.",
          "Scroll down and tap Add to Home Screen, then tap Add.",
        ],
      };
    case "android":
      return {
        summary:
          "Open your browser menu and choose Install app or Add to Home screen.",
        steps: [
          "Tap the browser menu (three dots).",
          "Choose Install app, or Add to Home screen.",
          "Confirm to add Sonder to your home screen.",
        ],
      };
    case "desktop":
      return {
        summary:
          "Use the install icon in your browser's address bar, or open the browser menu and choose Install Sonder.",
        steps: [
          "Open your browser menu or look for the install icon in the address bar.",
          "Choose Install Sonder (or Add to Home screen).",
          "Confirm — Sonder opens in its own standalone window.",
        ],
      };
  }
}

export function isInstallPromptDismissed(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return (
      window.localStorage.getItem(INSTALL_DISMISSED_STORAGE_KEY) === "true"
    );
  } catch {
    return false;
  }
}

export function dismissInstallPrompt(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(INSTALL_DISMISSED_STORAGE_KEY, "true");
  } catch {
    // Storage can be unavailable in private or restricted contexts.
  }
}
