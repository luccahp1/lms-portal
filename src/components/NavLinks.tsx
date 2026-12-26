"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { KitIcon } from "./kit";

export type NavItem = {
  href: string;
  label: string;
  badge?: number;
  exact?: boolean;
  /** Other addresses that belong to this page, e.g. one request under Work. */
  also?: string[];
  locked?: boolean;
  /** A small word on the right: "opens", "add-on". */
  tag?: string;
  /** Another site, in a new tab. */
  newTab?: boolean;
};

export type NavGroup = { label?: string; items: NavItem[] };

export function NavLinks({ groups }: { groups: NavGroup[] }) {
  const pathname = usePathname();
  const under = (href: string) => pathname === href || pathname.startsWith(href + "/");
  return (
    <>
      {groups.map((group) => (
        <div key={group.label ?? group.items[0]?.href} className="p-navg">
          {group.label && <div className="p-navg__l">{group.label}</div>}
          {group.items.map((item) => {
            const active = (item.exact ? pathname === item.href : under(item.href)) || Boolean(item.also?.some(under));
            const inner = (
              <>
                <span className="p-nav__bar" aria-hidden="true" />
                <span className="p-nav__t">{item.label}</span>
                {!!item.badge && (
                  <span className="p-nav__badge" key={item.badge}>
                    {item.badge}
                    <span className="sr-only"> waiting</span>
                  </span>
                )}
                {item.locked && <KitIcon name="lock" className="size-[13px] text-muted" />}
                {item.tag && <span className="p-nav__tag">{item.tag}</span>}
              </>
            );
            return item.newTab ? (
              <a key={item.href} href={item.href} target="_blank" rel="noopener" className="p-nav">
                {inner}
              </a>
            ) : (
              <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined} className="p-nav">
                {inner}
              </Link>
            );
          })}
        </div>
      ))}
    </>
  );
}
