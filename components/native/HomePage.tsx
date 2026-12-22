import Link from "next/link";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { md } from "@/components/site/md";
import VolumeBoosterTool from "./VolumeBoosterTool";
import { uiStringsFor } from "@/lib/ui-strings";
import type { NativeRouteProps } from "./registry";

/** The aside that sits beside the "no extension" prose: what Pro adds, in the
 * contract's own numbers, linking to the pricing page where tiers compare. */
const PRO_ASIDE = {
  title: "Need more than 600%?",
  body: "Pro lifts the cap to 500 MB, boosts up to 10 files in one pass and exports MP3 and FLAC. First month $1, then $2.99.",
  href: "/pricing/",
  label: "See Pro pricing",
};

/** The home page: the boost console on the first screen, then the sections
 * the copy gives, in their order, and the page ends back at the tool. */
export default function HomePage({ content }: NativeRouteProps) {
  const t = uiStringsFor("en");
  const cta = content.ctas?.[0];
  return (
    <>
      <SiteHeader />
      <main id="main" className="shell">
        <div className="top">
          <div className="hero">
            <h1>{content.h1}</h1>
          </div>
          <div id="tool" className="tool-anchor" data-tool="volume-booster">
            <VolumeBoosterTool t={t} />
          </div>
          <p className="lede">{md(content.heroText)}</p>
        </div>

        {content.sections.map((section) => (
          <section key={section.id} id={section.id} className="section" aria-labelledby={`${section.id}-title`}>
            <h2 id={`${section.id}-title`}>{section.title}</h2>
            {section.body ? <p className="prose-p">{md(section.body)}</p> : null}
            {section.steps?.length ? (
              <ol className="steps">
                {section.steps.map((step, index) => (
                  <li key={step.title ?? index}>
                    <strong>{step.title}</strong>
                    {step.body ? <span>{md(step.body)}</span> : null}
                  </li>
                ))}
              </ol>
            ) : null}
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
            {section.id === "why-browser" ? (
              <aside className="aside-card" aria-label="What the paid plan adds">
                <p className="aside-title">{PRO_ASIDE.title}</p>
                <p className="aside-body">{PRO_ASIDE.body}</p>
                <p className="aside-link">
                  <Link href={PRO_ASIDE.href}>{PRO_ASIDE.label}</Link>
                </p>
              </aside>
            ) : null}
          </section>
        ))}

        {content.faq?.length ? (
          <section id="faq" className="section" aria-labelledby="faq-title">
            <h2 id="faq-title">Questions</h2>
            <div className="faq">
              {content.faq.map((entry) => (
                <details key={entry.question}>
                  <summary>{entry.question}</summary>
                  <p>{md(entry.answer)}</p>
                </details>
              ))}
            </div>
          </section>
        ) : null}

        {cta ? (
          <section id="closing" className="section closing" aria-label="Back to the tool">
            <p className="closing-action">
              <Link className="text-link" href="#tool">
                {cta.label}
              </Link>
            </p>
          </section>
        ) : null}
      </main>
      <SiteFooter />
    </>
  );
}
