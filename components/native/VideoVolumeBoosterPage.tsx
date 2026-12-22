"use client";

import { Fragment } from "react";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { md } from "@/components/site/md";
import Link from "next/link";
import { uiStringsFor } from "@/lib/ui-strings";
import VolumeBoosterTool from "./VolumeBoosterTool";
import type { NativeRouteProps } from "./registry";

/** The video page's row: the honest "what you get back" prose beside the photo of the exact moment the page is for. */
function WhatYouGetRow({ section }: { section: NonNullable<NativeRouteProps["content"]["sections"]>[number] }) {
  return (
    <div className="media-row">
      <section id={section.id} className="section" aria-labelledby={`${section.id}-title`}>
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
      <figure className="framed-photo">
        <img
          src="/images/concert-phone.png"
          alt="A hand holding a phone to record a dimly lit concert stage — the loud room that comes home as a quiet video."
          loading="lazy"
          width={1880}
          height={1255}
        />
        <figcaption className="photo-credit">
          Filmed loud, played back quiet: the phone sat far from the speakers, so the recording
          kept a fraction of the room&apos;s real level — exactly the file the tool above is for.
        </figcaption>
      </figure>
    </div>
  );
}

/** Video volume booster: the tool first, the honest scope of its output beside the photo, then causes, FAQ, back to the tool. */
export default function VideoVolumeBoosterPage({ content }: NativeRouteProps) {
  const t = uiStringsFor("en");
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
              <VolumeBoosterTool t={t} />
            </div>
            <p className="lede">{md(content.heroText)}</p>
          </div>

          {content.sections.map((section) => (
            <Fragment key={section.id}>
              {section.id === "what-you-get-back" ? (
                <WhatYouGetRow section={section} />
              ) : (
                <section id={section.id} className="section" aria-labelledby={`${section.id}-title`}>
                  <h2 id={`${section.id}-title`}>{section.title}</h2>
                  {section.body ? <p className="prose-p">{md(section.body)}</p> : null}
                </section>
              )}
            </Fragment>
          ))}

          {content.faq?.length ? (
            <section className="section" aria-labelledby="faq-title">
              <h2 id="faq-title">Questions about boosting a video&apos;s volume</h2>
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
              Quiet video in your downloads folder right now? Bring it back up to the top of this
              page, drop it in, and take the louder track away.
            </p>
            <p className="closing-action">
              <a className="btn-primary" href="#tool">
                Boost my video&apos;s volume
              </a>
            </p>
            <p className="prose-p">
              No video in the job — just a quiet song or recording?{" "}
              <Link href="/">Boost an audio file instead</Link> on the home tool.
            </p>
          </section>
        </article>
      </main>
      <SiteFooter />
    </>
  );
}
