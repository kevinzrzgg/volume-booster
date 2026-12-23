"use client";

import Link from "next/link";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { md } from "@/components/site/md";
import VolumeBoosterTool from "./VolumeBoosterTool";
import { uiStringsFor } from "@/lib/ui-strings";
import type { NativeRouteProps } from "./registry";

/** The two step lists that read in order; every other list stays scannable. */
const STEP_SECTIONS = new Set(["boost-a-video-in-three-steps", "how-to-make-a-video-louder"]);

/** /video-volume-booster/: the video boost console on the first screen — one
 * short hint after the H1, the tool, then the longer lede — with the guide's
 * sections and the FAQ answers below the tool, ending back at the console. */
export default function VideoVolumeBoosterPage({ content }: NativeRouteProps) {
  const t = uiStringsFor("en");
  const primaryCta = content.ctas?.[0];
  const guideCta = content.ctas?.[1];
  return (
    <>
      <SiteHeader />
      <main id="main" className="shell">
        <div className="top">
          <div className="hero">
            <h1>{content.h1}</h1>
          </div>
          {content.toolHint ? <p className="lede">{md(content.toolHint)}</p> : null}
          <div id="tool" className="console" data-tool="volume-booster">
            <VolumeBoosterTool t={t} />
          </div>
          {content.heroText ? <p className="lede">{md(content.heroText)}</p> : null}
        </div>

        {content.sections.map((section) => (
          <section key={section.id} id={section.id} className="section" aria-labelledby={`${section.id}-title`}>
            <h2 id={`${section.id}-title`}>{section.title}</h2>
            {section.body ? <p className="prose-p">{md(section.body)}</p> : null}
            {section.items?.length ? (
              STEP_SECTIONS.has(section.id) ? (
                <ol className="steps">
                  {section.items.map((step, index) => (
                    <li key={step.title ?? index}>
                      <strong>{step.title}</strong>
                      {step.body ? <span>{md(step.body)}</span> : null}
                    </li>
                  ))}
                </ol>
              ) : (
                <ul className="point-list">
                  {section.items.map((item, index) => (
                    <li key={item.title ?? index}>
                      {item.title ? <strong>{item.title}</strong> : null}
                      {item.title && item.body ? " " : null}
                      {item.body ? <span>{md(item.body)}</span> : null}
                    </li>
                  ))}
                </ul>
              )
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

        {primaryCta ? (
          <section className="section closing" aria-labelledby="closing-title">
            <h2 id="closing-title">Make a quiet video louder now</h2>
            <p className="closing-action">
              <Link className="btn-primary" href="#tool">
                {primaryCta.label}
              </Link>
              {guideCta ? (
                <Link href={guideCta.href}>{guideCta.label}</Link>
              ) : null}
            </p>
          </section>
        ) : null}
      </main>
      <SiteFooter />
    </>
  );
}
