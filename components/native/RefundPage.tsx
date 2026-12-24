import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { md } from "@/components/site/md";
import { Faq } from "@/components/Layout";
import type { NativeRouteProps } from "./registry";

/** Refund policy: eligibility first, then the process, timing, subscriptions
 * and one-time licences, and the billing questions — ending at the contact
 * form, where a refund request actually starts. */
export default function RefundPage({ content }: NativeRouteProps) {
  const faq = (content.faq ?? []).map((item, index) => ({
    key: item.question ?? String(index),
    question: item.question,
    answer: item.answer,
  }));
  return (
    <>
      <SiteHeader />
      <main id="main" className="shell read">
        <div className="hero">
          <h1>{content.h1}</h1>
          <p className="lede">{md(content.heroText)}</p>
        </div>
        {content.sections.map((section) => (
          <section key={section.id} id={section.id} className="section" aria-labelledby={`${section.id}-title`}>
            <h2 id={`${section.id}-title`}>{section.title}</h2>
            {section.body ? <p className="prose-p">{md(section.body)}</p> : null}
            {section.items?.length ? (
              <ul className="point-list">
                {section.items.map((item, index) => (
                  <li key={item.title ?? index}>
                    {item.title ? <strong>{item.title}</strong> : null}
                    {item.title && item.body ? " " : null}
                    {item.body ? <span>{md(item.body)}</span> : null}
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
        ))}
        {faq.length ? (
          <section className="section" id="billing-faq" aria-labelledby="billing-faq-title">
            <h2 id="billing-faq-title">Billing questions</h2>
            <Faq items={faq} />
          </section>
        ) : null}
        <section className="section closing" aria-label="Request a refund">
          <p className="closing-action">
            <a className="btn-primary" href="/contact/">
              Request a refund
            </a>
          </p>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
