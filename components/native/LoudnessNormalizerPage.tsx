"use client";

import { Fragment } from "react";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { md } from "@/components/site/md";
import Link from "next/link";
import LoudnessNormalizerTool from "./LoudnessNormalizerTool";
import { uiStringsFor } from "@/lib/ui-strings";
import type { NativeRouteProps } from "./registry";

/** The tool's own peak meter, re-drawn as a headroom diagram: gain slides the peak toward the ceiling; the limiter holds it. */
function HeadroomDiagram() {
  return (
    <figure
      className="level-diagram"
      role="img"
      aria-label="Diagram of headroom: as gain rises the file's loudest peak climbs toward the 0 dBFS ceiling, and the limiter holds it just below so nothing clips."
    >
      <div className="meter" aria-hidden="true">
        {Array.from({ length: 12 }, (_, i) => (
          <i key={i} className={i < 7 ? "seg lit" : i < 9 ? "seg lit hot" : undefined} />
        ))}
        <span className="safe-mark" style={{ left: "calc(100% - 4px)" }} />
      </div>
      <figcaption aria-hidden="true">
        <span>original peak</span>
        <span>limiter takes over</span>
        <span>0 dBFS ceiling</span>
      </figcaption>
    </figure>
  );
}

/** Loudness normalizer: measure LUFS, pick a target, download — on this page.
 * The first screen is the tool alone under its h1; the intro line sits under
 * the tool; the three approved sections follow in content order, the headroom
 * diagram rides with "Normalize or boost" (its clipping item), then the FAQ
 * and one action back to the tool. */
export default function LoudnessNormalizerPage({ content }: NativeRouteProps) {
  const primaryCta = content.ctas?.find((cta) => cta.primary) ?? content.ctas?.[0];
  return (
    <>
      <SiteHeader />
      <main id="main" className="shell">
        <article>
          <div className="top">
            <div className="hero">
              <h1>{content.h1}</h1>
            </div>
            <div id="tool" className="tool-anchor">
              <LoudnessNormalizerTool t={uiStringsFor("en")} />
            </div>
            <p className="lede">{md(content.heroText)}</p>
          </div>
          {content.sections.map((section) => (
            <Fragment key={section.id}>
              <section id={section.id} className="section" aria-labelledby={`${section.id}-title`}>
                <h2 id={`${section.id}-title`}>{section.title}</h2>
                {section.body ? <p className="prose-p">{md(section.body)}</p> : null}
                {section.steps?.length ? (
                  <ol className="steps">
                    {section.steps.map((step) => (
                      <li key={step.title}>
                        <strong>{step.title}</strong>
                        <span>{md(step.body)}</span>
                      </li>
                    ))}
                  </ol>
                ) : null}
                {section.items?.length ? (
                  <ul className="point-list">
                    {section.items.map((item) => (
                      <li key={item.title}>
                        {/* Title and colon share one text node so the rendered
                            text reads "Boosting: Adds…" with no stray space. */}
                        {item.title ? <strong className="ss-point-title">{`${item.title}: `}</strong> : null}
                        <span>{md(item.body)}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </section>
              {section.id === "normalize-or-boost" ? <HeadroomDiagram /> : null}
            </Fragment>
          ))}
          {content.faq?.length ? (
            <section className="section" aria-labelledby="faq-title">
              <h2 id="faq-title">Questions about the loudness normalizer</h2>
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
            <p className="prose-p">
              Only need one MP3 louder? The{" "}
              <Link href="/increase-mp3-volume/">increase MP3 volume</Link> tool gives a single
              file the same limiter-protected boost, MP3 in and MP3 out.
            </p>
            <p className="closing-action">
              <a className="btn-primary" href="#tool">
                {primaryCta?.label ?? "Normalize my files"}
              </a>
            </p>
          </section>
        </article>
      </main>
      <SiteFooter />
    </>
  );
}
