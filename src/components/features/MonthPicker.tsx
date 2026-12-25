"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

/** Which month the report shows. The month lives in the address, so it can be linked to. */
export function MonthPicker({ month, months }: { month: string; months: { value: string; label: string }[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <label className="p-month">
      Month
      <select value={month} aria-busy={pending} onChange={(e) => start(() => router.push(`/portal/results?month=${e.target.value}`, { scroll: false }))}>
        {months.map((m) => (
          <option key={m.value} value={m.value}>
            {m.label}
          </option>
        ))}
      </select>
    </label>
  );
}
