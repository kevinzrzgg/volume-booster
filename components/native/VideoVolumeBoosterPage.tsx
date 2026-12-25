"use client";

import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { md } from "@/components/site/md";
import Link from "next/link";
import VolumeBoosterTool from "./VolumeBoosterTool";
import { uiStringsFor } from "@/lib/ui-strings";
import type { NativeRouteProps } from "./registry";

/** Video Volume Booster: the same boost console preset for a video's sound
 * track (the picture never changes), then the page's sections in content
 * order: the three numbered steps with the concert photo (the visitor's real
 * moment: a loud stage recorded into a quiet file), the exports table with
 * the original-container row marked, the video-vs-audio prose, the FAQ, and
 * one action back to the tool. */
export default function VideoVolumeBoosterPage({ content }: NativeRouteProps) {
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
            <div id="tool" className="tool-anchor" data-tool="volume-booster">
              <VolumeBoosterTool t={uiStringsFor("en")} />
            </div>
            <p className="lede">{md(content.heroText)}</p>
          </div>
          {content.sections.map((section) => {
            if (section.steps?.length) {
              return (
                <section key={section.id} id={section.id} className="section" aria-labelledby={`${section.id}-title`}>
                  <h2 id={`${section.id}-title`}>{section.title}</h2>
                  {section.body ? <p className="prose-p">{md(section.body)}</p> : null}
                  <ol className="steps">
                    {section.steps.map((step) => (
                      <li key={step.title}>
                        <strong>{step.title}</strong>
                        <span>{md(step.body)}</span>
                      </li>
                    ))}
                  </ol>
                  <figure className="page-figure">
                    <img
                      src="/images/derived/concert-phone.w960.webp"
                      width={960}
                      height={641}
                      alt="A hand holds a phone recording a dimly lit concert stage, with a blurred crowd around it holding up phones under red and teal stage lights."
                      loading="lazy"
                    />
                    <figcaption>
                      A phone held up in the crowd — a loud stage recorded into a quiet file, the exact job this page
                      does.
                    </figcaption>
                  </figure>
                </section>
              );
            }
            if (section.id === "exports-and-formats") {
              return (
                <section key={section.id} id={section.id} className="section" aria-labelledby={`${section.id}-title`}>
                  <h2 id={`${section.id}-title`}>{section.title}</h2>
                  <p className="prose-p">{md(section.body)}</p>
                  <table className="target-table">
                    <tbody>
                      <tr>
                        <th scope="row">Videos it accepts</th>
                        <td>MP4, MOV, MKV, AVI, WebM</td>
                      </tr>
                      <tr>
                        <th scope="row">Free download</th>
                        <td>MP4 — the picture untouched, the sound louder</td>
                      </tr>
                      <tr className="table-pro">
                        <th scope="row">Keep the original container</th>
                        <td>
                          <strong>Pro:</strong> a MOV stays a MOV, MKV stays MKV, AVI stays AVI, WebM stays WebM
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </section>
              );
            }
            return (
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
            );
          })}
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
            <p className="prose-p">
              The loud file is an MP3 rather than a video? The{" "}
              <Link href="/increase-mp3-volume/">increase MP3 volume</Link> tool runs the same
              limiter-guarded boost on the audio file itself, in and out.
            </p>
            <p className="closing-action">
              <a className="btn-primary" href="#tool">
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
