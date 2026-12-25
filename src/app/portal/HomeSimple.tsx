import type { Viewer } from "@/lib/data/viewer";
import { getClient } from "@/lib/data/clients";
import { listNeedsYou } from "@/lib/data/needs";
import { getSiteStats } from "@/lib/data/stats";
import { getLatestNote, listWorkLog } from "@/lib/data/updates";
import { billingGlance } from "@/lib/data/billing-glance";
import { formatDay, formatMoney, lines, today } from "@/lib/format";
import { greeting, lastThirty, versusBefore } from "@/lib/home";
import { Count, KitHead } from "@/components/kit";
import { ButtonLink } from "@/components/ui";
import { NeedsYou } from "@/components/features/NeedsYou";

/** Home in Simple view: one number, what they need to do, what we did, and whether they owe anything. */
export async function HomeSimple({ viewer }: { viewer: Viewer }) {
  const client = await getClient(viewer);
  const [needs, stats, workLog, note, bill] = await Promise.all([
    listNeedsYou(viewer),
    getSiteStats(viewer),
    listWorkLog(viewer),
    getLatestNote(viewer),
    billingGlance(viewer, client),
  ]);
  const now = today();
  const month = now.slice(0, 7);
  const { cur, prev } = lastThirty(stats, now);
  const goingWell = prev && cur.leads > 0 && cur.leads >= prev.leads;
  // Leads when there are any, visits otherwise.
  const hero =
    cur.leads > 0
      ? { n: cur.leads, before: prev?.leads, one: "person contacted you through your website.", many: "people contacted you through your website." }
      : { n: cur.visits, before: prev?.visits, one: "visit to your website.", many: "visits to your website." };
  const versus = versusBefore(hero.n, hero.before);
  // Our own words for this month when we've written them, else what the work log says.
  const written = note?.month.startsWith(month) ? lines(note.wins) : [];
  const did = (written.length ? written : workLog.filter((w) => w.doneOn.startsWith(month)).map((w) => w.title)).slice(0, 3);
  const { owed, next, paysOn, processing } = bill;
  const late = owed.overdueCount > 0 && !processing;
  const money = processing
    ? "Your payment is on its way."
    : late
      ? `You have ${formatMoney(owed.overdue)} past due.`
      : owed.owing
        ? `You owe ${formatMoney(owed.owing)}. ${paysOn ? `Autopay pays it on ${formatDay(paysOn)}.` : `It’s due ${formatDay(owed.nextDue!)}.`}`
        : `You’re all paid up.${next ? (next.paysOn ? ` Your next invoice pays itself on ${formatDay(next.paysOn)}.` : ` Your next invoice comes on ${formatDay(next.invoiceOn)}.`) : ""}`;

  return (
    <div className="p-simple">
      <KitHead
        big
        kicker={new Date(`${now}T12:00:00Z`).toLocaleDateString("en-CA", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" })}
        title={`${greeting()}, ${viewer.name.split(" ")[0]}.${goingWell ? " Things are going well." : ""}`}
      />
      {hero.n > 0 && (
        <section className="p-hero k-reveal" aria-labelledby="last30">
          <b className="p-hero__n">
            <Count value={hero.n} />
          </b>
          <div>
            <h2 id="last30">Last 30 days</h2>
            <p>
              {hero.n === 1 ? hero.one : hero.many}
              {versus && ` That’s ${versus}.`}
            </p>
          </div>
        </section>
      )}
      <NeedsYou needs={needs} simple />
      {did.length > 0 && (
        <section className="p-card p-card--big k-reveal" aria-labelledby="did">
          <h2 id="did" className="p-h2">
            What we did this month
          </h2>
          <ul className="p-bullets">
            {did.map((d) => (
              <li key={d}>{d}</li>
            ))}
          </ul>
        </section>
      )}
      <section className={`p-strip k-reveal ${late ? "p-strip--late" : ""}`} aria-label="Billing">
        <p>{money}</p>
        {owed.owing > 0 && !paysOn && !processing && <ButtonLink href="/portal/billing">Pay now</ButtonLink>}
        <ButtonLink href="/portal/messages" variant="secondary">
          Message us
        </ButtonLink>
      </section>
    </div>
  );
}
