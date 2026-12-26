"use client";

import { useEffect, useRef, useState } from "react";
import { KitIcon } from "./kit";

type Toast = { text: string; tone?: "good" | "bad"; undo?: () => void };

const EVENT = "portal-toast";
const SHOWN_MS = 4000;

/** Says what just happened, from anywhere in the browser. With `undo`, offers to take it back. */
export function toast(t: Toast) {
  window.dispatchEvent(new CustomEvent<Toast>(EVENT, { detail: t }));
}

/** The one place toasts appear. A new one replaces the last. Pointing at it or tabbing into it holds it open. */
export function Toaster() {
  const [current, setCurrent] = useState<(Toast & { id: number }) | null>(null);
  const [held, setHeld] = useState(false);
  const n = useRef(0);

  useEffect(() => {
    const show = (e: Event) => {
      setHeld(false);
      setCurrent({ ...(e as CustomEvent<Toast>).detail, id: ++n.current });
    };
    window.addEventListener(EVENT, show);
    return () => window.removeEventListener(EVENT, show);
  }, []);

  useEffect(() => {
    if (!current || held) return;
    const t = setTimeout(() => setCurrent(null), SHOWN_MS);
    return () => clearTimeout(t);
  }, [current, held]);

  return (
    <div className="p-toasts" role="status" aria-live="polite">
      {current && (
        <div
          key={current.id}
          className={`p-toast ${current.tone === "bad" ? "p-toast--bad" : ""}`}
          onMouseEnter={() => setHeld(true)}
          onMouseLeave={() => setHeld(false)}
          onFocus={() => setHeld(true)}
          onBlur={() => setHeld(false)}
        >
          {current.tone !== "bad" && <KitIcon name="check" />}
          <span>{current.text}</span>
          {current.undo && (
            <button
              type="button"
              onClick={() => {
                current.undo!();
                setCurrent(null);
              }}
            >
              Undo
            </button>
          )}
        </div>
      )}
    </div>
  );
}
