"use client";

import { useEffect } from "react";
import { settleMotion } from "@/components/KitClient";

/** Prints the page; the print styles in globals.css leave out the menu and buttons and fit it on one sheet. */
export function PrintButton({ label = "1-page snapshot" }: { label?: string }) {
  // Paper is white, so a dark page prints in the light colours. Numbers further down that have
  // not counted up yet go to their final value.
  useEffect(() => {
    const root = document.documentElement;
    let was: string | null = null;
    const before = () => {
      settleMotion();
      was = root.getAttribute("data-theme");
      root.setAttribute("data-theme", "light");
    };
    const after = () => (was === null ? root.removeAttribute("data-theme") : root.setAttribute("data-theme", was));
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => {
      window.removeEventListener("beforeprint", before);
      window.removeEventListener("afterprint", after);
    };
  }, []);
  return (
    <button type="button" className="k-btn print:hidden" onClick={() => window.print()}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="M12 3v12m0 0l-5-5m5 5l5-5M5 21h14" />
      </svg>
      {label}
    </button>
  );
}
