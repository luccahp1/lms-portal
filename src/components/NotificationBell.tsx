"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { markNotificationsSeenAction } from "@/app/actions";
import { currentHref } from "@/lib/old-urls";
import { KitIcon, type KitIconName } from "./kit";

export type BellItem = {
  id: string;
  kind: string;
  title: string;
  body: string;
  href: string;
  createdAt: string;
  unread: boolean;
};

// Each kind gets the icon and colour of the page it leads to.
const LOOK: Record<string, { icon: KitIconName; c: string }> = {
  invoice: { icon: "bill", c: "k-c-forest" },
  payment: { icon: "check", c: "k-c-forest" },
  reminder: { icon: "clock", c: "k-c-coral" },
  pricing: { icon: "bill", c: "k-c-amber" },
  autopay: { icon: "card", c: "k-c-jay" },
  message: { icon: "chat", c: "k-c-jay" },
  request: { icon: "req", c: "k-c-violet" },
  website: { icon: "web", c: "k-c-violet" },
  file: { icon: "file", c: "k-c-amber" },
  todo: { icon: "todo", c: "k-c-coral" },
  report: { icon: "report", c: "k-c-jay" },
  update: { icon: "bell", c: "k-c-forest" },
  work: { icon: "history", c: "k-c-forest" },
};

/**
 * Next's client-side navigation doesn't move :target, so after following a link with a #anchor
 * (e.g. /portal/billing#pay-LMS-0006) find that element once the page has drawn, bring it into
 * view and flash it.
 */
function flashAnchor(href: string) {
  const hash = href.split("#")[1];
  if (!hash) return;
  const id = decodeURIComponent(hash);
  const until = Date.now() + 4000;
  const look = () => {
    const el = document.getElementById(id);
    if (!el) {
      if (Date.now() < until) setTimeout(look, 100);
      return;
    }
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.classList.remove("is-target");
    void el.offsetWidth;
    el.classList.add("is-target");
    setTimeout(() => el.classList.remove("is-target"), 2700);
  };
  setTimeout(look, 60);
}

function ago(iso: string) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)} d ago`;
  return new Date(iso).toLocaleDateString("en-CA", { month: "short", day: "numeric" });
}

/**
 * The bell top right. Glows while something came in since this person last opened it; opening it
 * stops the glow (and tells the server, except in an admin's "View as client" preview). Each item
 * leads to the page it is about: Billing to pay, Messages, the request, Files, Needs you.
 */
export function NotificationBell({ items, unread, canMark }: { items: BellItem[]; unread: number; canMark: boolean }) {
  const [open, setOpen] = useState(false);
  const newest = items[0]?.createdAt ?? "";
  // The newest notification at the moment the bell was last opened here: a newer one glows again.
  const [cleared, setCleared] = useState<string | null>(null);
  // Which ones were new when the panel opened, so they stay marked while it is open.
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const [, start] = useTransition();
  const box = useRef<HTMLDivElement>(null);
  const pathname = usePathname();
  const glowing = unread > 0 && cleared !== newest;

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

  const toggle = () => {
    if (open) return setOpen(false);
    setFresh(new Set(glowing ? items.filter((i) => i.unread).map((i) => i.id) : []));
    setOpen(true);
    if (glowing) {
      setCleared(newest);
      if (canMark) start(() => markNotificationsSeenAction());
    }
  };

  const label = glowing ? `Notifications, ${unread} new` : "Notifications";
  return (
    <div className="k-bellw" ref={box}>
      <button
        type="button"
        className={`k-iconbtn k-bell${glowing ? " is-new" : ""}`}
        onClick={toggle}
        aria-label={label}
        title={label}
        aria-expanded={open}
        aria-haspopup="true"
        data-testid="bell"
      >
        <KitIcon name="bell" />
        {glowing && <span className="k-bell__n">{unread > 9 ? "9+" : unread}</span>}
      </button>
      {open && (
        <div className="k-ntf" role="dialog" aria-label="Notifications">
          <div className="k-ntf__head">
            <b>Notifications</b>
            <small>{fresh.size ? `${fresh.size} new` : "You're all caught up"}</small>
          </div>
          {items.length ? (
            <ul className="k-ntf__list">
              {items.map((n) => {
                const look = LOOK[n.kind] ?? LOOK.update;
                const href = currentHref(n.href);
                const inner = (
                  <>
                    <span className={`k-ntf__ic ${look.c}`}>
                      <KitIcon name={look.icon} />
                    </span>
                    <span>
                      <span className="k-ntf__t">{n.title}</span>
                      {n.body && <span className="k-ntf__b">{n.body}</span>}
                      <time className="k-ntf__time" dateTime={n.createdAt}>
                        {ago(n.createdAt)}
                      </time>
                    </span>
                  </>
                );
                const cls = `k-ntf__item${fresh.has(n.id) ? " is-new" : ""}`;
                return (
                  <li key={n.id}>
                    {href ? (
                      <Link
                        href={href}
                        className={cls}
                        onClick={() => {
                          setOpen(false);
                          flashAnchor(href);
                        }}
                      >
                        {inner}
                      </Link>
                    ) : (
                      <div className={cls}>{inner}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="k-ntf__empty">Nothing yet. Invoices, replies, reminders and updates from us show up here.</p>
          )}
        </div>
      )}
    </div>
  );
}
