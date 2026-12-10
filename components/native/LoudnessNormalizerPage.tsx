import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { md } from "@/components/site/md";
import Link from "next/link";
import type { NativeRouteProps } from "./registry";

/** Loudness Normalizer: LUFS-targeted normalization, the on-device engine preset for an even level. */
export default function LoudnessNormalizerPage({ content }: NativeRouteProps) {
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
          </section>
        ))}
        {content.faq?.length ? (
          <section className="section" aria-labelledby="faq-title">
            <h2 id="faq-title">Questions about normalizing</h2>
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
        <section className="section" aria-label="Related page">
          <p className="prose-p">
            Working with a quiet video instead of a quiet audio file? The{" "}
            <Link href="/video-volume-booster/">video volume booster</Link> boosts an MP4 or WebM's
            sound track in your browser the same way.
          </p>
        </section>
        <section className="section closing" aria-label="Back to the tool">
          <p className="closing-action">
            <a className="btn-primary" href={primaryCta?.href ?? "/"}>
              {primaryCta?.label ?? "Normalize a file now"}
            </a>
          </p>
        </section>
        </article>
      </main>
      <SiteFooter />
    </>
  );
}
