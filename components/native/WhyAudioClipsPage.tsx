import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { md } from "@/components/site/md";
import Link from "next/link";
import type { NativeRouteProps } from "./registry";

/** Why Audio Clips: the guide page on what clipping is, why gain past 0 dBFS
 * distorts, and how to boost with headroom. The hardcoded meter figure is an
 * illustrative diagram, not a real measurement. */
function MeterSegment({ lit, variant }: { lit: boolean; variant?: "clip" }) {
  return (
    <span
      className={`seg${lit ? " lit" : ""}${lit && variant === "clip" ? " clip" : ""}`}
    />
  );
}

function MeterFigure() {
  const before: Array<{ lit: boolean; variant?: "clip" }> = [];
  for (let i = 0; i < 12; i++) before.push({ lit: true, variant: i >= 10 ? "clip" : undefined });
  const after: Array<{ lit: boolean }> = [];
  for (let i = 0; i < 12; i++) after.push({ lit: i < 9 });
  return (
    <figure className="before-after-figure">
      <div>
        <p className="figure-label">Before (illustrative): peaks pushed past 0 dBFS clip</p>
        <div className="meter" aria-hidden="true">
          {before.map((seg, i) => (
            <MeterSegment key={i} lit={seg.lit} variant={seg.variant} />
          ))}
        </div>
      </div>
      <div>
        <p className="figure-label">After (illustrative): peaks held at the safe limit</p>
        <div className="meter" aria-hidden="true">
          {after.map((seg, i) => (
            <MeterSegment key={i} lit={seg.lit} />
          ))}
          <span className="safe-mark" style={{ left: "75%" }} />
        </div>
      </div>
      <figcaption className="figure-label">
        Illustrative diagram of a peak meter, drawn to explain clipping — not a measurement from a real file, and not a depiction of repair.
      </figcaption>
    </figure>
  );
}

export default function WhyAudioClipsPage({ content }: NativeRouteProps) {
  const primaryCta = content.ctas?.find((cta) => cta.primary) ?? content.ctas?.[0];
  return (
    <>
      <SiteHeader />
      <main id="main" className="shell">
        <article className="read">
        <div className="hero">
          <h1>{content.h1}</h1>
          <p className="lede">{md(content.heroText)}</p>
        </div>
        {content.sections.map((section) => (
          <section key={section.id} id={section.id} className="section" aria-labelledby={`${section.id}-title`}>
            <h2 id={`${section.id}-title`}>{section.title}</h2>
            {section.body ? <p className="prose-p">{md(section.body)}</p> : null}
            {section.id === "what-clipping-sounds-like" ? <MeterFigure /> : null}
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
                    {item.body
                      ? item.body
                          .split("\n")
                          .filter((part) => part.trim())
                          .map((part, line) => <span key={line}>{md(part)}</span>)
                      : null}
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
        ))}
        {content.faq?.length ? (
          <section className="section" aria-labelledby="faq-title">
            <h2 id="faq-title">Questions about clipping</h2>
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
              {primaryCta?.label ?? "Boost a file now"}
            </a>
          </p>
          <p className="prose-p">
            Working out whether a browser extension or an online tool is right for your job?{" "}
            <Link href="/extension-or-online/">Volume Booster extension or online tool</Link> compares both.
          </p>
        </section>
        </article>
      </main>
      <SiteFooter />
    </>
  );
}
