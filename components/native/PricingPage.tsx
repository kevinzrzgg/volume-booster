import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { md } from "@/components/site/md";
import { Faq, Plans, PlanCard } from "@/components/Layout";
import type { ReactNode } from "react";
import type { NativeRouteProps } from "./registry";

/** Pricing: the billing toggle beside the page's compact title line, every
 * plan's name, big price, call to action and allowance in one look, the
 * recommended plan banded with the only filled button, the comparison table
 * and the billing questions below. Every figure is what checkout charges
 * today: the intro price is the headline with the regular price struck
 * through; the year shows its monthly equivalent and the saving. */

function savingLine(children: ReactNode): ReactNode {
  return <p className="plan-save">{children}</p>;
}

const proFeatures = [
  "10 files per task",
  "Files up to 2 GB",
  "MP3 and MP4 export",
  "Original video containers kept — MOV, MKV, AVI, WebM",
  "20 saved presets in your account",
  "Priority email support",
];

// The yearly card shares Pro's allowances (the comparison table below lists
// them once per plan), so its list carries facts this page does not state
// elsewhere instead of repeating the monthly card's lines.
const proYearlyFeatures = [
  "Everything in Pro monthly",
  "Refundable within 14 days of the yearly charge",
  "MP3 and MP4 export",
  "Boosts run in your browser — files never upload",
  "Priority email support",
];

const lifetimeFeatures = [
  "Everything in Pro, one payment",
  "25 files per task",
  "Files up to 5 GB",
  "MP3 and MP4 export",
  "Original video containers kept — MOV, MKV, AVI, WebM",
  "100 saved presets",
  "Early access to new features",
];

export default function PricingPage({ content }: NativeRouteProps) {
  const plans = content.sections.find((section) => section.id === "plans");
  const comparison = content.sections.find((section) => section.id === "comparison");
  const table = comparison?.table;
  const faqSection = content.sections.find((section) => section.id === "faq");
  const faq = (content.faq ?? []).map((item, index) => ({
    key: item.question ?? String(index),
    question: item.question,
    answer: item.answer,
  }));
  return (
    <>
      <SiteHeader />
      <main id="main" className="shell">
        <div className="hero pricing-hero">
          <h1>{content.h1}</h1>
        </div>

        <section id="plans" className="section" aria-labelledby="plans-title">
          <h2 id="plans-title">{plans?.title ?? "Plans"}</h2>
          <Plans
            periods={{ month: "Monthly billing", year: "Yearly billing", label: "Billing period" }}
            defaultPeriod="month"
          >
            <PlanCard
              name="Free"
              price="$0"
              period="forever"
              features={[
                "1 file per task",
                "Files up to 100 MB",
                "MP3 and MP4 export",
                "No sign-up, no upload",
              ]}
              className="plan-lower"
              action={
                <a className="btn-ghost" href="/">
                  Boost a file free
                </a>
              }
            >
              <ul className="ss-plan-features plan-next" aria-label="What the next plan adds">
                <li>10 files per task</li>
                <li>Cancel anytime</li>
                <li>Original video containers kept</li>
              </ul>
            </PlanCard>

            <PlanCard
              name="Pro monthly"
              price={
                <>
                  <s className="plan-was">$4.99</s> $1
                </>
              }
              period="first month"
              terms="Then $4.99/mo. Cancel anytime. First month for new customers."
              features={proFeatures}
              featured
              billing="month"
              action={
                <a
                  className="btn-primary"
                  href="/api/pay/checkout?plan=pro"
                  data-shipsite-checkout
                  data-product="pro"
                  data-shipsite-cta
                  data-shipsite-moment="page"
                  data-shipsite-offer="pro-first-month-1"
                >
                  Get Pro for $1
                </a>
              }
            >
              {savingLine("First month $1 for new customers — then the regular $4.99/month.")}
            </PlanCard>

            <PlanCard
              name="Pro yearly"
              price="$39"
              period="per year"
              terms="About $3.25/mo, billed once a year. Cancel anytime."
              features={proYearlyFeatures}
              billing="year"
              action={
                <a
                  className="btn-ghost"
                  href="/api/pay/checkout?plan=pro-annual"
                  data-shipsite-checkout
                  data-product="pro-annual"
                  data-shipsite-cta
                  data-shipsite-moment="page"
                  data-shipsite-offer="pro-annual"
                >
                  Get Pro yearly
                </a>
              }
            >
              {savingLine(
                "First year: $39 against $55.89 paying monthly ($1 first month, then 11 months at $4.99) — save $16.89. Later years: $39 against $59.88 at the regular $4.99/month.",
              )}
            </PlanCard>

            <PlanCard
              name="Lifetime"
              price="$49"
              period="once"
              terms="One-time. Never bills again."
              features={lifetimeFeatures}
              action={
                <a
                  className="btn-ghost"
                  href="/api/pay/checkout?plan=lifetime"
                  data-shipsite-checkout
                  data-product="lifetime"
                  data-shipsite-cta
                  data-shipsite-moment="page"
                  data-shipsite-offer="lifetime"
                >
                  Buy Lifetime license
                </a>
              }
            >
              {savingLine(
                "Less than even an introductory first year of Pro monthly ($55.89): at the regular $4.99/month it has paid for itself by month 10.",
              )}
            </PlanCard>
          </Plans>
          <p className="lede plans-lede">{md(content.heroText)}</p>
          <p className="plan-note">
            Checkout opens on a hosted payment page after you sign in with Google; card details never reach this site.
          </p>
          <p className="plan-note">
            <a href="/account/" data-shipsite-restore-purchase>
              Already bought a plan? Sign in to restore it.
            </a>
          </p>
          <p className="plan-note">
            Already paying?{" "}
            <a href="/api/pay/portal" data-shipsite-billing-portal>
              Manage or cancel your plan
            </a>{" "}
            in the payment provider&rsquo;s billing portal — sign in with Google and it opens straight there.
          </p>
        </section>

        {comparison && table ? (
          <section id={comparison.id} className="section" aria-labelledby={`${comparison.id}-title`}>
            <h2 id={`${comparison.id}-title`}>{comparison.title}</h2>
            {comparison.body ? <p className="prose-p">{md(comparison.body)}</p> : null}
            <div className="ss-scroll">
              <table className="compare-table">
                <caption>{table.caption}</caption>
                <thead>
                  <tr>
                    <th scope="col">
                      <span className="visually-hidden">Feature</span>
                    </th>
                    {table.columns.map((column) => (
                      <th key={column} scope="col">
                        {column}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {table.rows.map((row) => (
                    <tr key={row.cells[0]}>
                      {row.cells.map((cell, index) =>
                        index === 0 ? (
                          <th key={index} scope="row">
                            {cell}
                          </th>
                        ) : (
                          <td key={index} className={index === 1 ? "is-pro" : undefined}>
                            {cell}
                          </td>
                        ),
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="table-note">
              Checked against checkout on <time dateTime={table.lastCheckedAt ?? "2026-12-22"}>22 December 2026</time>.
            </p>
          </section>
        ) : null}

        {faq.length ? (
          <section id="faq" className="section" aria-labelledby="faq-title">
            <h2 id="faq-title">{faqSection?.title ?? "Billing questions"}</h2>
            <Faq items={faq} />
          </section>
        ) : null}

        <section className="section closing" aria-label="Back to the tool">
          <p className="closing-action">
            <a className="btn-primary" href="/">
              Boost a file now
            </a>
          </p>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
