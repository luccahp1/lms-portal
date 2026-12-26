import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import nextConfig from "../next.config";
import { currentHref, OLD_URLS } from "@/lib/old-urls";

describe("portal addresses that moved", () => {
  it("redirects every old page, and none of them is still a page", async () => {
    const redirects = await nextConfig.redirects!();
    expect(redirects.map((r) => [r.source, r.destination])).toEqual([
      ["/portal/reports", "/portal/results"],
      ["/portal/rankings", "/portal/results?tab=rankings"],
      ["/portal/requests", "/portal/work?tab=requests"],
      ["/portal/todos", "/portal#needs-you"],
      ["/portal/brand", "/portal/files#brand"],
    ]);
    for (const { from, to } of OLD_URLS) {
      expect(existsSync(`src/app${from}/page.tsx`), from).toBe(false);
      expect(existsSync(`src/app${to.replace(/[?#].*/, "")}/page.tsx`), to).toBe(true);
    }
    // One request and the new-request form keep their addresses.
    expect(existsSync("src/app/portal/requests/new/page.tsx")).toBe(true);
    expect(existsSync("src/app/portal/requests/[id]/page.tsx")).toBe(true);
  });

  it("sends stored notification links to the new place, keeping month and anchor", () => {
    expect(currentHref("/portal/reports?month=2026-11")).toBe("/portal/results?month=2026-11");
    expect(currentHref("/portal/rankings")).toBe("/portal/results?tab=rankings");
    expect(currentHref("/portal/todos")).toBe("/portal#needs-you");
    expect(currentHref("/portal/brand")).toBe("/portal/files#brand");
    expect(currentHref("/portal/requests/0f0e/x")).toBe("/portal/requests/0f0e/x");
    expect(currentHref("/portal/requests/new")).toBe("/portal/requests/new");
    expect(currentHref("/portal/billing#pay-LMS-0006")).toBe("/portal/billing#pay-LMS-0006");
    expect(currentHref("")).toBe("");
  });
});
