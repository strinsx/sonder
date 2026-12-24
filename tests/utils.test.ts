import { describe, expect, it } from "vitest";

import { cn } from "@/lib/utils";

describe("cn", () => {
  it("merges conflicting Tailwind classes with the last value winning", () => {
    expect(cn("px-2 text-sm", "px-4")).toBe("text-sm px-4");
  });

  it("drops falsy values", () => {
    expect(cn("rounded-lg", false && "hidden", undefined, "text-foreground")).toBe(
      "rounded-lg text-foreground",
    );
  });
});
