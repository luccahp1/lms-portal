"use client";

/** Prints the page; the print styles in globals.css leave out the menu and buttons. */
export function PrintButton() {
  return (
    <button type="button" className="k-btn k-btn--sm print:hidden" onClick={() => window.print()}>
      Save as PDF
    </button>
  );
}
