import Link from "next/link";
import { logout } from "@/app/(auth)/actions";
import { initials } from "@/lib/format";
import { KitMotion, MenuButton, Scrim, ThemeToggle } from "./KitClient";
import { Toaster } from "./Toast";
import { NavLinks, type NavGroup } from "./NavLinks";

/**
 * The same shell as LMS Dash: the dark brand band with the forest rule, the account chip top
 * right, the left nav, and the page on a light canvas. Built from src/kit; the portal's own
 * pieces (p- classes) are in src/app/portal.css.
 */
export function AppShell({
  agencyName,
  subtitle,
  identity,
  nav,
  banner,
  controls,
  account,
  navFoot,
  view,
  children,
}: {
  agencyName: string;
  subtitle: string;
  /** The account chip. With an href it opens that page. */
  identity: { title: string; detail: string; href?: string };
  nav: NavGroup[];
  /** Shown above the page, e.g. the "View as client" notice. */
  banner?: React.ReactNode;
  /** Between the LIVE pill and the theme toggle (the client portal's bell). */
  controls?: React.ReactNode;
  /** Replaces the account chip, for a login with more than one company. */
  account?: React.ReactNode;
  /** At the bottom of the nav, above Log out. */
  navFoot?: React.ReactNode;
  /** Changes when the same address shows a different page (Simple view), so it animates in again. */
  view?: string;
  children: React.ReactNode;
}) {
  const chip = (
    <>
      <span className="k-av">{initials(identity.title)}</span>
      <span className="k-chip__t">
        <span>{identity.title}</span>
        <small>{identity.detail}</small>
      </span>
    </>
  );
  return (
    <>
      <header className="k-band">
        <MenuButton />
        <a className="k-brand" href="/portal" aria-label={`${agencyName} home`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/mark.svg" alt="" width={30} height={31} />
          <span className="k-brand__text">
            <span className="k-brand__wm">{agencyName}</span>
            <span className="k-brand__sub">{subtitle}</span>
          </span>
        </a>
        <span className="k-band__sp" />
        <span className="k-live" id="live" title="Updates by themselves">
          <i />
          <span>LIVE</span>
        </span>
        {controls}
        <ThemeToggle />
        {account ?? (
          <div className="k-chip">
            {identity.href ? (
              <Link href={identity.href} className="k-chip__btn" aria-label={`${identity.title}, ${identity.detail}`}>
                {chip}
              </Link>
            ) : (
              <span className="k-chip__btn">{chip}</span>
            )}
          </div>
        )}
      </header>
      <div className="k-shell">
        <nav className="k-side" id="side" aria-label="Main">
          <NavLinks groups={nav} />
          <div className="k-side__foot">
            {navFoot}
            <form action={logout}>
              <button type="submit" className="p-nav">
                <span className="p-nav__bar" aria-hidden="true" />
                <span className="p-nav__t">Log out</span>
              </button>
            </form>
          </div>
        </nav>
        <Scrim />
        <main className="k-main" id="main">
          <div className="p-col">
            {banner}
            {children}
          </div>
        </main>
      </div>
      <Toaster />
      <KitMotion view={view} />
    </>
  );
}
