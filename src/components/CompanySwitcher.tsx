"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { switchCompanyAction } from "@/app/actions";
import { initials } from "@/lib/format";

export type Company = { id: string; name: string; current: boolean };

/**
 * The account chip top right, for a login that can open more than one company: it opens a list of
 * them, and picking one reloads the portal as that company (src/lib/data/companies.ts). Settings,
 * where the chip leads for everyone else, is at the bottom of the list.
 */
export function CompanySwitcher({ companies, person }: { companies: Company[]; person: string }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const current = companies.find((c) => c.current) ?? companies[0]!;

  const pathname = usePathname();

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="k-chip" ref={box}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        title={`${person}: switch company`}
        aria-expanded={open}
        aria-haspopup="true"
        data-testid="company-switcher"
      >
        <span className="k-av">{initials(current.name)}</span>
        <span className="k-chip__t">
          <span>{current.name}</span>
          <small>{person} · Switch company</small>
        </span>
        <svg className="k-chip__car" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M4 6l4 4 4-4" />
        </svg>
      </button>
      {open && (
        <div className="k-pop" role="menu" aria-label="Switch company">
          <div className="k-pop__h k-mono">Switch company</div>
          {companies.map((c) => (
            <form key={c.id} action={switchCompanyAction}>
              <input type="hidden" name="clientId" value={c.id} />
              <button type="submit" role="menuitem" aria-current={c.current} disabled={c.current}>
                <span className="k-av">{initials(c.name)}</span>
                <span>{c.name}</span>
              </button>
            </form>
          ))}
          <Link href="/portal/settings" role="menuitem">
            <span className="k-av k-av--jay">{initials(person)}</span>
            <span>Settings</span>
          </Link>
        </div>
      )}
    </div>
  );
}
