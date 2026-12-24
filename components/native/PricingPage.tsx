import { Faq } from "@/components/Layout";
import { md } from "@/components/site/md";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";

import type { NativeRouteProps } from "./registry";
import type { PricingCard } from "./PricingCards";
import { PricingCards } from "./PricingCards";

/**
 * The pricing page, per the owner's drawing of 2026-12-24: four plans — Free,
 * Pro, Studio and the one-time Credit Pack — Pro and Studio with their own
 * Monthly / Yearly switch (monthly open by default; the yearly view shows the
 * per-month equivalent, the billed yearly amount and the saving). Every
 * figure here is the pricing contract: Free 1 file / 500 MB; Pro $4.99/mo
 * with the $2 first month for new customers, $39/yr; Studio $9.99/mo,
 * $99/yr; Credit Pack $19.95 once for 100 boosts. The amounts must equal what
 * checkout charges (backend/plans.mjs and the Waffo products).
 */

const CARDS: readonly PricingCard[] = [
  {
    name: "Free",
    plan: "free",
    amount: "$0",
    period: "forever",
    terms: "No sign-up. Nothing uploads — it runs in this browser.",
    features: [
      "1 file per task",
      "Files up to 500 MB",
      "MP3, WAV audio and MP4 video export",
      "Nothing leaves your device",
    ],
    action: { button: "Boost a file free", href: "/", secondary: true },
  },
  {
    name: "Pro",
    plan: "pro",
    chip: "popular",
    featured: true,
    features: [
      "10 files per task",
      "Files up to 2 GB",
      "MP3, WAV audio and MP4 video export",
      "Original video containers kept — MOV, MKV, AVI, WebM",
      "20 saved presets",
    ],
    states: {
      month: {
        amount: "$2",
        was: "$4.99",
        period: "first month",
        terms: "Then $4.99/mo. Cancel anytime. New customers only.",
        button: "Get Pro — $2 first month",
        href: "/api/pay/checkout?plan=pro&offer=pro-first-month-2&moment=pricing",
        plan: "pro",
        offer: "pro-first-month-2",
      },
      year: {
        amount: "$3.25",
        period: "/mo",
        terms: "Billed $39 a year. Cancel anytime.",
        save: "Save 35% vs monthly",
        button: "Get Pro yearly — $39/yr",
        href: "/api/pay/checkout?plan=pro-annual&moment=pricing",
        plan: "pro-annual",
      },
    },
  },
  {
    name: "Studio",
    plan: "studio",
    features: [
      "Everything in Pro",
      "25 files per task",
      "Files up to 5 GB",
      "100 saved presets",
      "Priority email support",
    ],
    states: {
      month: {
        amount: "$9.99",
        period: "/mo",
        terms: "Everything in Pro with more room. Cancel anytime.",
        button: "Get Studio — $9.99/mo",
        href: "/api/pay/checkout?plan=studio&moment=pricing",
        plan: "studio",
      },
      year: {
        amount: "$8.25",
        period: "/mo",
        terms: "Billed $99 a year. Cancel anytime.",
        save: "Save 17% vs monthly",
        button: "Get Studio yearly — $99/yr",
        href: "/api/pay/checkout?plan=studio-annual&moment=pricing",
        plan: "studio-annual",
      },
    },
  },
  {
    name: "Credit Pack",
    plan: "credit-pack",
    chip: "one-payment",
    amount: "$19.95",
    period: "once",
    terms: "No subscription, no renewal.",
    features: [
      "100 boosts — one payment, never expire",
      "Studio's per-task ability: 25 files per task, files up to 5 GB",
      "Original video containers kept",
      "Boosts wait on your account until you spend them",
    ],
    action: {
      button: "Buy Credit Pack — $19.95",
      href: "/api/pay/checkout?plan=credit-pack&moment=pricing",
      plan: "credit-pack",
    },
  },
];

function offerFromHref(href: string): string | undefined {
  try {
    return new URL(href, "https://volumebooster.internal").searchParams.get("offer") ?? undefined;
  } catch {
    return undefined;
  }
}

export default function PricingPage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language ?? "en");
  const labels = {
    monthly: t.billingMonthly,
    yearly: t.billingYearly,
    group: t.billingPeriodGroup,
    mostPopular: t.planChipPopular,
    onePayment: t.planChipOnePayment,
  };
  const table = content.sections.find((section) => section.id === "comparison")?.table;
  const checkedAt = table?.lastCheckedAt ?? "2026-12-24";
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
        <div className="hero pricing-hero">
          <h1>{content.h1}</h1>
          {content.ctas.length ? (
            <div className="cta-row">
              {content.ctas.map((cta, index) => (
                <a
                  key={cta.label}
                  className={index === 0 ? "btn-primary" : "btn-ghost"}
                  href={cta.href}
                  data-shipsite-checkout
                  data-product={cta.product}
                  data-shipsite-cta
                  data-shipsite-moment="page"
                  data-shipsite-offer={offerFromHref(cta.href)}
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
                {section.items?.length ? (
                  <div className="plans-items">
                    {section.items.map((item) => (
                      <div className="plans-item" key={item.title}>
                        <h3>{item.title}</h3>
                        <p>{md(item.body)}</p>
                      </div>
                    ))}
                  </div>
                ) : null}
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
                    Manage your subscription in the billing portal.
                  </a>
                </p>
              </section>
            );
          }
          if (section.id === "comparison") {
            return (
              <section id="comparison" className="section" aria-labelledby="comparison-title" key={section.id}>
                <h2 id="comparison-title">{section.title}</h2>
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
                                <td key={index} className={index === 1 ? "is-pro" : undefined}>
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
