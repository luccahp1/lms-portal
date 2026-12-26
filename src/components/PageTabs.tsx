import Link from "next/link";

/** Tabs inside a page. The open one lives in ?tab=, so each has its own address and Back works. */
export function PageTabs({
  label,
  tabs,
  current,
  children,
}: {
  label: string;
  tabs: { id: string; label: string; href: string; badge?: number }[];
  current: string;
  /** On the right of the bar, e.g. the month picker. */
  children?: React.ReactNode;
}) {
  return (
    <div className="p-tabs print:hidden">
      <nav aria-label={label}>
        {tabs.map((t) => (
          <Link key={t.id} href={t.href} scroll={false} aria-current={t.id === current ? "page" : undefined}>
            {t.label}
            {!!t.badge && <span className="p-nav__badge">{t.badge}</span>}
          </Link>
        ))}
      </nav>
      {children}
    </div>
  );
}
