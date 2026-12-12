import Link from "next/link";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { md } from "@/components/site/md";
import type { NativeRouteProps } from "./registry";

/** Extension or online: the honest comparison page. Content only — the same
 * header, footer, type and section components as the site's other guides. */
export default function ExtensionOrOnlinePage({ content }: NativeRouteProps) {
  return (
    <>
      <SiteHeader />
      <main id="main" className="shell">
        <article>
          <div className="hero">
            <h1>{content.h1}</h1>
            <p className="lede">{md(content.heroText)}</p>
            {content.ctas?.length ? (
              <div className="cta-row">
                {content.ctas.map((cta) => (
                  <Link
                    key={cta.href}
                    href={cta.href}
                    className={cta.primary ? "btn-primary" : "btn-ghost"}
                  >
                    {cta.label}
                  </Link>
                ))}
              </div>
            ) : null}
          </div>
          {content.sections.map((section) => (
            <section key={section.id} id={section.id} className="section" aria-labelledby={`${section.id}-title`}>
              <h2 id={`${section.id}-title`}>{section.title}</h2>
              {section.body ? <p className="prose-p">{md(section.body)}</p> : null}
              {section.items?.length ? (
                <ul className="point-list">
                  {section.items.map((item) => (
                    <li key={item.title}>
                      {item.title ? <strong>{item.title}</strong> : null}
                      {item.title ? " — " : null}{md(item.body)}
                    </li>
                  ))}
                </ul>
              ) : null}
            </section>
          ))}
          {content.faq?.length ? (
            <section className="section" aria-labelledby="faq-title">
              <h2 id="faq-title">Questions about extensions and the online tool</h2>
              <div className="faq">
                {content.faq.map((entry) => (
                  <details key={entry.question}>
                    <summary>{entry.question}</summary>
                    <p className="prose-p">{md(entry.answer)}</p>
                  </details>
                ))}
              </div>
            </section>
          ) : null}
          <section className="section closing" id="boost" aria-label="Boost a file">
            <p className="prose-p">
              The tool itself is on the homepage. Open it and boost the file there.
            </p>
            <p className="closing-action">
              <Link className="btn-primary" href="/">
                Boost a file now
              </Link>
            </p>
          </section>
        </article>
      </main>
      <SiteFooter />
    </>
  );
}
