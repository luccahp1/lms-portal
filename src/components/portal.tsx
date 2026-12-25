import Link from "next/link";

/** A white card with a heading: the building block of every portal page. */
export function Panel({
  title,
  sub,
  end,
  id,
  className = "",
  children,
}: {
  title: React.ReactNode;
  sub?: React.ReactNode;
  /** On the right of the heading, usually a PanelLink. */
  end?: React.ReactNode;
  id?: string;
  className?: string;
  children?: React.ReactNode;
}) {
  return (
    <section id={id} className={`p-card k-reveal ${className}`}>
      <div className="p-head">
        <h2 className="p-h2">{title}</h2>
        {sub && <span className="p-sub">{sub}</span>}
        {end && <span className="p-head__end">{end}</span>}
      </div>
      {children}
    </section>
  );
}

export function PanelLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link className="p-link" href={href}>
      {children} <span aria-hidden="true">→</span>
    </Link>
  );
}

export type TagTone = "good" | "amber" | "jay" | "coral" | "violet" | "mute";

/** A small filled label: a status, or the result of a check. */
export function Tag({ tone = "mute", children }: { tone?: TagTone; children: React.ReactNode }) {
  return <span className={`p-tag p-tag--${tone}`}>{children}</span>;
}
