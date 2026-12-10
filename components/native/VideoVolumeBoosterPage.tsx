import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { md } from "@/components/site/md";
import type { NativeRouteProps } from "./registry";

/** Video Volume Booster: the on-device engine preset for boosting a video's sound track, as a content page. */
export default function VideoVolumeBoosterPage({ content }: NativeRouteProps) {
  const primaryCta = content.ctas?.find((cta) => cta.primary) ?? content.ctas?.[0];
  return (
    <>
      <SiteHeader />
      <main id="main" className="shell">
        <article>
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
                {section.items.map((item) => (
                  <li key={item.title}>
                    {item.title ? <strong className="ss-point-title">{item.title}</strong> : null}
                    {item.title && item.body ? ": " : null}
                    <span>{md(item.body)}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
        ))}
        {content.faq?.length ? (
          <section className="section" aria-labelledby="faq-title">
            <h2 id="faq-title">Questions about boosting video volume</h2>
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
        <section className="section closing" aria-label="Back to the tool">
          <p className="closing-action">
            <a className="btn-primary" href={primaryCta?.href ?? "/"}>
              {primaryCta?.label ?? "Boost a video now"}
            </a>
          </p>
        </section>
        </article>
      </main>
      <SiteFooter />
    </>
  );
}
