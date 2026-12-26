"use client";

import { useEffect } from "react";
import { markMessagesSeenAction } from "@/app/actions";

/** Marks the thread read while it is on screen, so the Messages badge clears. */
export function MessagesSeen({ unread }: { unread: number }) {
  useEffect(() => {
    if (unread && document.visibilityState === "visible") void markMessagesSeenAction();
  }, [unread]);
  return null;
}
