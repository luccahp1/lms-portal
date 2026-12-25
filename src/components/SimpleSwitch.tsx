"use client";

import { useOptimistic, useTransition } from "react";
import { setSimpleViewAction } from "@/app/actions";
import { Switch } from "./Switch";

/** Simple view on or off. From the header it also goes Home, where the change shows. */
export function SimpleSwitch({ on, disabled, inHeader = false }: { on: boolean; disabled: boolean; inHeader?: boolean }) {
  const [busy, start] = useTransition();
  const [shown, show] = useOptimistic(on);
  const flip = () =>
    start(async () => {
      show(!shown);
      await setSimpleViewAction(!shown, inHeader);
    });
  return (
    <Switch on={shown} disabled={disabled || busy} onClick={flip} className={inHeader ? "p-switch--band" : ""}>
      {inHeader ? "Simple view" : "Open the portal in Simple view"}
    </Switch>
  );
}
