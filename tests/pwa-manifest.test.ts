import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import manifest from "@/app/manifest";

function pngSize(filePath: string): { width: number; height: number } {
  const bytes = readFileSync(filePath);
  expect(bytes.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  return {
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20),
  };
}

describe("PWA manifest and icons", () => {
  it("describes an installable Sonder app starting at Today", () => {
    const config = manifest();
    expect(config.name).toBe("Sonder");
    expect(config.short_name).toBe("Sonder");
    expect(config.description).toMatch(/Content Idea/i);
    expect(config.start_url).toBe("/today");
    expect(config.scope).toBe("/");
    expect(config.display).toBe("standalone");
    expect(config.background_color).toMatch(/^#[0-9a-f]{6}$/i);
    expect(config.theme_color).toMatch(/^#[0-9a-f]{6}$/i);
    expect(config.icons).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ sizes: "192x192", type: "image/png" }),
        expect.objectContaining({ sizes: "512x512", type: "image/png" }),
        expect.objectContaining({
          sizes: "192x192",
          type: "image/png",
          purpose: "maskable",
        }),
        expect.objectContaining({
          sizes: "512x512",
          type: "image/png",
          purpose: "maskable",
        }),
      ]),
    );
  });

  it("ships real PNG icon files with matching dimensions", () => {
    const config = manifest();
    for (const icon of config.icons ?? []) {
      expect(icon.src).toBeTruthy();
      const filePath = path.join(process.cwd(), "public", icon.src!);
      expect(existsSync(filePath), `${icon.src} should exist`).toBe(true);
      const { width, height } = pngSize(filePath);
      const [expectedWidth, expectedHeight] = icon
        .sizes!.split("x")
        .map(Number);
      expect(width).toBe(expectedWidth);
      expect(height).toBe(expectedHeight);
    }

    const appleIcon = path.join(
      process.cwd(),
      "public",
      "icons",
      "apple-touch-icon.png",
    );
    expect(existsSync(appleIcon)).toBe(true);
    expect(pngSize(appleIcon)).toEqual({ width: 180, height: 180 });
  });

  it("ships a root-scoped service worker script", () => {
    const swPath = path.join(process.cwd(), "public", "sw.js");
    expect(existsSync(swPath)).toBe(true);
    const source = readFileSync(swPath, "utf8");
    expect(source).toMatch(/addEventListener\(["']install["']/);
    expect(source).toMatch(/addEventListener\(["']activate["']/);
    expect(source).toMatch(/addEventListener\(["']fetch["']/);
    expect(source).toMatch(/addEventListener\(["']push["']/);
    expect(source).toMatch(/addEventListener\(["']notificationclick["']/);
    expect(source).toContain("showNotification");
    expect(source).toContain("/today");
  });
});
