import Link from "next/link";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { md } from "@/components/site/md";
import VolumeBoosterTool from "./VolumeBoosterTool";
import { uiStringsFor } from "@/lib/ui-strings";
import type { NativeRouteProps } from "./registry";

/** The home page: the boost console on the first screen, then the sections
 * the copy gives, in their order, and the page ends back at the tool. */
export default function HomePage({ content }: NativeRouteProps) {
  const t = uiStringsFor("en");
  const closing = content.sections[content.sections.length - 1];
  const body = content.sections.slice(0, content.sections.length - 1);
  const cta = content.ctas?.[0];
  return (
    <>
      <SiteHeader />
      <main id="main" className="shell">
        <div className="top">
          <div className="hero">
            <h1>{content.h1}</h1>
          </div>
          <div id="tool" className="console" data-tool="volume-booster">
            <VolumeBoosterTool t={t} />
          </div>
          <p className="lede">{md(content.heroText)}</p>
        </div>

        {body.map((section) => (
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
            {section.id === "limits-and-safety" ? <PeaksFigure /> : null}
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

        {closing ? (
          <section id={closing.id} className="section closing" aria-labelledby={`${closing.id}-title`}>
            <h2 id={`${closing.id}-title`}>{closing.title}</h2>
            {closing.body ? <p className="prose-p">{md(closing.body)}</p> : null}
            {cta ? (
              <p className="closing-action">
                <Link className="btn-primary" href="#tool">
                  {cta.label}
                </Link>
              </p>
            ) : null}
          </section>
        ) : null}
      </main>
      <SiteFooter />
    </>
  );
}

/** One figure of the section's own subject: a before/after peak diagram drawn
 * in code, the way the limiter works — the boosted peak lands just under the
 * ceiling. Numbers are the tool's documented example, not a live result. */
function PeaksFigure() {
  return (
    <figure className="peaks-figure" aria-label="Diagram of a peak before and after boosting with the limiter engaged">
      <svg viewBox="0 0 560 128" role="img" focusable="false" aria-label="Peak diagram: the boosted waveform touches the 0 dBFS ceiling without clipping over it">
        <text x="0" y="20" className="pf-label">Peak before boost</text>
        <rect x="0" y="28" width="230" height="18" rx="4" className="pf-track" />
        <rect x="0" y="28" width="118" height="18" rx="4" className="pf-bar" />
        <text x="126" y="42" className="pf-num">−14.2 dB</text>
        <text x="0" y="80" className="pf-label">After +9.5 dB, limiter on</text>
        <rect x="0" y="88" width="230" height="18" rx="4" className="pf-track" />
        <rect x="0" y="88" width="214" height="18" rx="4" className="pf-bar pf-hot" />
        <text x="222" y="102" className="pf-num pf-num-accent">−0.6 dB</text>
        <line x1="242" y1="16" x2="242" y2="112" className="pf-safe" />
        <text x="250" y="112" className="pf-safe-label">0 dB ceiling</text>
      </svg>
      <figcaption>
        The limiter holds the boosted peak just under full scale, so loud never turns into distorted.
      </figcaption>
    </figure>
  );
}
