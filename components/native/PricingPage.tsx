import { Faq } from "@/components/Layout";
import { md } from "@/components/site/md";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";
import { CheckoutNotice } from "./CheckoutNotice";

import type { NativeRouteProps } from "./registry";
import type { PricingCard } from "./PricingCards";
import { PricingCards } from "./PricingCards";

/**
 * The pricing page, per the regenerated contract (monetization/1.3): three
 * cards — Pro monthly (featured: large $1 first-month price with the regular
 * $6/mo struck beside it and "then $6/mo" noted), Pro yearly (large $5/mo
 * equivalent, billed $60 a year, the 17% saving noted) and Free (visually
 * quiet, placed below the paid tiers). No in-card toggle: every card carries
 * one price, so each tier's price is stated once and both billing periods
 * are always visible. The figures are the contract's and equal
 * backend/plans.mjs — what checkout will charge when payment readiness
 * resumes. Until then checkout_hold (payment_review) closes every entrance:
 * the links below carry no funnel attributes and answer with the paused
 * state (checkout_paused), which the page's CheckoutNotice explains.
 */

const PRO_FEATURES: readonly string[] = [
  "10 files per task",
  "Files up to 5000 MB",
  "MP3 and WAV export",
  "Everything in Free, with the limits lifted",
];

const CARDS: readonly PricingCard[] = [
  {
    name: "Pro",
    plan: "pro",
    chip: "popular",
    featured: true,
    amount: "$1",
    was: "$6",
    period: "first month",
    terms: "Then $6/mo. Cancel anytime. New customers only.",
    features: PRO_FEATURES,
    action: {
      button: "Get Pro — $1 first month",
      href: "/api/pay/checkout?plan=pro&offer=pro-first-month-1&moment=pricing",
    },
  },
  {
    name: "Pro yearly",
    plan: "pro-annual",
    amount: "$5",
    period: "/mo",
    terms: "Billed $60 a year. Cancel anytime.",
    save: "Save 17% vs monthly",
    features: PRO_FEATURES,
    action: {
      button: "Get Pro yearly — $60/yr",
      href: "/api/pay/checkout?plan=pro-annual&moment=pricing",
    },
  },
  {
    name: "Free",
    plan: "free",
    amount: "$0",
    period: "forever",
    terms: "No sign-up. Nothing uploads — it runs in this browser.",
    features: [
      "1 source file per task",
      "Files up to 200 MB",
      "Saves each result as MP3 and WAV",
      "No watermark, no waiting",
    ],
    action: { button: "Boost a file free", href: "/", secondary: true },
  },
];

export default function PricingPage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language ?? "en");
  const labels = { mostPopular: t.planChipPopular };
  const table = content.sections.find((section) => section.id === "compare")?.table;
  const checkedAt = table?.lastCheckedAt ?? "2026-12-29";
  const checkedLabel = new Date(`${checkedAt}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

  return (
    <>
      <SiteHeader />
      <main id="main" className="shell">
        <CheckoutNotice />
        <div className="hero pricing-hero">
          <h1>{content.h1}</h1>
          <p className="lede">{md(content.heroText)}</p>
          {content.ctas.length ? (
            <div className="cta-row">
              {content.ctas.map((cta, index) => (
                <a
                  key={cta.label}
                  className={index === 0 ? "btn-primary" : "btn-ghost"}
                  href={cta.href}
                >
                  {cta.label}
                </a>
              ))}
            </div>
          ) : null}
        </div>

        {content.sections.map((section) => {
          if (section.id === "plans") {
            return (
              <section id="plans" className="section" aria-labelledby="plans-title" key={section.id}>
                <h2 id="plans-title">{section.title}</h2>
                {section.body ? <p className="prose-p">{md(section.body)}</p> : null}
                <PricingCards cards={CARDS} labels={labels} />
                <p className="plan-note">
                  Checkout is paused while payment is under review. The prices above are the ones
                  checkout will charge when it resumes — nothing can be bought yet.
                </p>
                {section.items?.length ? (
                  <div className="plans-items">
                    {section.items.map((item, index) => (
                      <div className="plans-item" key={`${item.title}-${index}`}>
                        <h3>{item.title}</h3>
                        <p>{md(item.body)}</p>
                      </div>
                    ))}
                  </div>
                ) : null}
                <p className="plan-note">
                  <a href="/account/" data-shipsite-restore-purchase>
                    Already bought a plan? Sign in to restore it.
                  </a>
                </p>
                <p className="plan-note">
                  Already paying?{" "}
                  <a href="/api/pay/portal" data-shipsite-billing-portal>
                    Manage your subscription in the billing portal.
                  </a>
                </p>
              </section>
            );
          }
          if (section.id === "compare") {
            return (
              <section id="compare" className="section" aria-labelledby="compare-title" key={section.id}>
                <h2 id="compare-title">{section.title}</h2>
                {section.body ? <p className="prose-p">{md(section.body)}</p> : null}
                {table ? (
                  <>
                    <div className="ss-scroll">
                      <table className="compare-table">
                        <caption>{table.caption}</caption>
                        <thead>
                          <tr>
                            <th scope="col">
                              <span className="visually-hidden">Feature</span>
                            </th>
                            {table.columns.map((column) => (
                              <th scope="col" key={column}>{column}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {table.rows.map((row) => (
                            <tr key={row.cells[0]}>
                              <th scope="row">{row.cells[0]}</th>
                              {row.cells.slice(1).map((cell, index) => (
                                <td key={index} className={index === 0 ? "is-pro" : undefined}>
                                  {cell}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <p className="table-note">
                      Checked against checkout on <time dateTime={checkedAt}>{checkedLabel}</time>.
                    </p>
                  </>
                ) : null}
              </section>
            );
          }
          return (
            <section id={section.id} className="section" aria-labelledby={`${section.id}-title`} key={section.id}>
              <h2 id={`${section.id}-title`}>{section.title}</h2>
              {section.body ? <p className="prose-p">{md(section.body)}</p> : null}
            </section>
          );
        })}

        {content.faq?.length ? (
          <section id="faq" className="section" aria-labelledby="faq-title">
            <h2 id="faq-title">Questions about the plans</h2>
            <Faq items={content.faq} />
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
