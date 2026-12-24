import { describe, expect, it } from "vitest";

import {
  detectInstallPlatform,
  getInstallGuidance,
} from "@/lib/sonder/install";

describe("install guidance helpers", () => {
  it("detects iPhone, iPad, and Android browsers", () => {
    expect(
      detectInstallPlatform(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1",
      ),
    ).toBe("ios");
    expect(
      detectInstallPlatform(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15",
        5,
      ),
    ).toBe("ios");
    expect(
      detectInstallPlatform(
        "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36",
      ),
    ).toBe("android");
    expect(
      detectInstallPlatform(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0 Safari/537.36",
      ),
    ).toBe("desktop");
  });

  it("gives clear manual add-to-home-screen steps per platform", () => {
    const ios = getInstallGuidance("ios");
    expect(ios.summary).toMatch(/Share/i);
    expect(ios.summary).toMatch(/Add to Home Screen/i);
    expect(ios.steps.join(" ")).toMatch(/Safari/i);

    const android = getInstallGuidance("android");
    expect(android.summary).toMatch(/menu|Add to Home/i);
    expect(android.steps.length).toBeGreaterThanOrEqual(2);

    const desktop = getInstallGuidance("desktop");
    expect(desktop.summary).toMatch(/address bar|menu/i);
    expect(desktop.steps.length).toBeGreaterThanOrEqual(2);
  });
});
