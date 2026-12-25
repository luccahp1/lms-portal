import { Panel } from "@/components/portal";
import { faqItems } from "@/lib/billing";

/** Billing questions and answers, beside the invoices on Billing. */
export function BillingFaq({ monthlyCents }: { monthlyCents: number | null | undefined }) {
  return (
    <Panel title="Billing questions" sub="How billing works under your agreement">
      <div className="k-faq">
        {faqItems(monthlyCents).map((i) => (
          <details key={i.q}>
            <summary>{i.q}</summary>
            <p>{i.a}</p>
          </details>
        ))}
      </div>
    </Panel>
  );
}
