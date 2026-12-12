"use client";

import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { md } from "@/components/site/md";
import Link from "next/link";
import { uiStringsFor } from "@/lib/ui-strings";
import type { NativeRouteProps } from "./registry";

/** Make audio louder online: the same on-device booster as the homepage, on this page. */
export default function MakeAudioLouderPage({ content }: NativeRouteProps) {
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
          </div>
          <p className="cta-row">
            <Link href="/#tool" className="btn btn-primary">
              {t.notReady}
            </Link>
          </p>
          <p className="lede">{md(content.heroText)}</p>
          {content.sections
            .filter((section) => section.id === "tool")
            .map((section) => (
              <p key={section.id} className="lede">
                {section.body ? md(section.body) : null}
              </p>
            ))}
          {content.sections
            .filter((section) => section.id !== "tool")
            .map((section) => (
              <section key={section.id} id={section.id} className="section" aria-labelledby={`${section.id}-title`}>
                <h2 id={`${section.id}-title`}>{section.title}</h2>
                {section.body ? <p className="prose-p">{md(section.body)}</p> : null}
                {section.id === "how-to" && section.items?.length ? (
                  <ol className="steps">
                    {section.items.map((step, index) => (
                      <li key={step.title ?? index}>
                        <strong>{step.title}</strong>
                        {step.body ? <span>{md(step.body)}</span> : null}
                      </li>
                    ))}
                  </ol>
                ) : section.items?.length ? (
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
          <section className="section closing" aria-label="Related page">
            <p className="prose-p">
              Deciding between a browser extension and an online tool?{" "}
              <Link href="/extension-or-online/">volume booster extension</Link> or an online tool — this page compares both.
            </p>
            <p className="prose-p">
              Quiet <em>video</em> instead of a quiet audio file? The{" "}
              <Link href="/video-volume-booster/">video volume booster</Link> raises an MP4 or WebM&apos;s sound track
              in your browser the same way.
            </p>
          </section>
          {content.faq?.length ? (
            <section className="section" aria-labelledby="faq-title">
              <h2 id="faq-title">Questions about making audio louder</h2>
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
        </article>
      </main>
      <SiteFooter />
    </>
  );
}
