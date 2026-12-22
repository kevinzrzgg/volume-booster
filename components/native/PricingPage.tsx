import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { md } from "@/components/site/md";
import type { NativeRouteProps } from "./registry";

/**
 * Pricing: what the buyer decides on this page is which plan and which billing.
 * Every paid button is that plan's checkout link (never a trip through the
 * pricing page); the intro offer ($1 first month, Pro monthly) is the entry
 * offer and leads the page; yearly and lifetime stand beside it as comparison.
 */
const ENTRY_OFFER = "pro-first-month-1";

function checkout(plan: string, offer?: string) {
  return {
    href: `/api/pay/checkout?plan=${plan}`,
    "data-shipsite-checkout": "",
    "data-product": plan,
    "data-shipsite-cta": "",
    "data-shipsite-moment": "page",
    ...(offer ? { "data-shipsite-offer": offer } : {}),
  } as const;
}

export default function PricingPage({ content }: NativeRouteProps) {
  const plans = content.sections.find((section) => section.id === "plans");
  const comparison = content.sections.find((section) => section.id === "comparison");
  const faqHeading = content.sections.find((section) => section.id === "faq");
  const rows = comparison?.table?.rows ?? [];
  const columns = comparison?.table?.columns ?? [];

  return (
    <>
      <SiteHeader />
      <main id="main" className="shell">
        <article>
          <div className="hero hero-tight">
            <h1>{content.h1}</h1>
            <p className="lede">{md(content.heroText)}</p>
          </div>

          {/* The plans, side by side on one screen. Pro monthly is the entry
              offer: accent band, the only filled button. */}
          <section id="plans" className="section" aria-labelledby="plans-title">
            <h2 id="plans-title">{plans?.title ?? "Plans"}</h2>
            {plans?.body ? <p className="prose-p">{md(plans.body)}</p> : null}
            <div className="plan-grid">
              <div className="plan-card">
                <h3>Free</h3>
                <p className="plan-price">
                  <span className="plan-figure">$0</span>
                  <span className="plan-terms">forever</span>
                </p>
                <ul className="plan-perks">
                  <li>600% boost cap</li>
                  <li>Files up to 100 MB</li>
                  <li>1 file per job</li>
                  <li>WAV export</li>
                </ul>
                <a className="btn-outline" href="/">Open the booster</a>
                <p className="plan-terms">No account needed to start.</p>
              </div>

              <div className="plan-card plan-card-recommended">
                <p className="plan-flag">Recommended</p>
                <h3>Pro monthly</h3>
                <p className="plan-price">
                  <span className="plan-figure">$1</span>
                  <span className="plan-terms">for your first month, then <s>$2.99</s>/mo</span>
                </p>
                <ul className="plan-perks">
                  <li>800% boost cap</li>
                  <li>Files up to 500 MB</li>
                  <li>10 files per job</li>
                  <li>WAV, MP3 and FLAC export</li>
                  <li>20 saved presets</li>
                </ul>
                <a className="btn-primary" {...checkout("pro", ENTRY_OFFER)}>Start Pro for $1</a>
                <p className="plan-terms">$1 is your first month, for new customers; then $2.99/mo. Cancel anytime.</p>
              </div>

              <div className="plan-card">
                <h3>Pro yearly</h3>
                <p className="plan-price">
                  <span className="plan-figure">$2.00</span>
                  <span className="plan-terms">/mo, billed $24 yearly</span>
                </p>
                <p className="plan-save">Save about $12 a year compared to monthly</p>
                <ul className="plan-perks">
                  <li>Everything in Pro monthly</li>
                  <li>About a third cheaper</li>
                </ul>
                <a className="btn-outline" {...checkout("pro-annual")}>Buy Pro yearly</a>
                <p className="plan-terms">$24 billed once a year.</p>
              </div>

              <div className="plan-card">
                <h3>Lifetime</h3>
                <p className="plan-price">
                  <span className="plan-figure">$19</span>
                  <span className="plan-terms">once</span>
                </p>
                <p className="plan-save">No renewal, ever</p>
                <ul className="plan-perks">
                  <li>Everything in Pro monthly</li>
                  <li>Pay once, keep it</li>
                </ul>
                <a className="btn-outline" {...checkout("lifetime")}>Buy Lifetime once</a>
                <p className="plan-terms">One payment, every Pro benefit for good.</p>
              </div>
            </div>
            <p className="trust-line">
              Every plan is covered by the <a href="/refund-policy/">14-day refund policy</a>.
            </p>
          </section>

          <section id="comparison" className="section" aria-labelledby="comparison-title">
            <h2 id="comparison-title">{comparison?.title ?? "What separates the plans"}</h2>
            {comparison?.body ? <p className="prose-p">{md(comparison.body)}</p> : null}
            <div className="ss-scroll">
              <table className="plans-table">
                {comparison?.table?.caption ? <caption>{comparison.table.caption}</caption> : null}
                <thead>
                  <tr>
                    <th scope="col">Plan</th>
                    {columns.map((column, index) => (
                      <th key={column} scope="col" className={index === 0 ? "col-recommended" : undefined}>{column}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, index) => (
                    <tr key={index}>
                      <th scope="row">{row.cells[0]}</th>
                      {row.cells.slice(1).map((cell, cellIndex) => (
                        <td key={cellIndex} className={cellIndex === 0 ? "col-recommended" : undefined}>{cell}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section id="faq" className="section" aria-labelledby="faq-title">
            <h2 id="faq-title">{faqHeading?.title ?? "Billing questions"}</h2>
            {faqHeading?.body ? <p className="prose-p">{md(faqHeading.body)}</p> : null}
            <div className="faq-list">
              {(content.faq ?? []).map((item) => (
                <details key={item.question}>
                  <summary>{item.question}</summary>
                  <p>{md(item.answer)}</p>
                </details>
              ))}
            </div>
          </section>

          <section className="section closing" aria-label="Back to the tool">
            <p className="closing-action">
              <a className="btn-primary" href="/">Boost a file now</a>
            </p>
          </section>
        </article>
      </main>
      <SiteFooter />
    </>
  );
}
