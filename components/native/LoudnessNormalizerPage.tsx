"use client";

import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { md } from "@/components/site/md";
import Link from "next/link";
import LoudnessNormalizerTool from "./LoudnessNormalizerTool";
import type { NativeRouteProps } from "./registry";

/** Loudness normalizer: measure LUFS, pick a target, download — on this page. */
export default function LoudnessNormalizerPage({ content }: NativeRouteProps) {
  return (
    <>
      <SiteHeader />
      <main id="main" className="shell">
        <article>
          <div className="top">
            <div className="hero">
              <h1>{content.h1}</h1>
            </div>
            <p className="lede">{md(content.heroText)}</p>
            {content.sections
              .filter((section) => section.id === "tool")
              .map((section) => (
                <p key={section.id} className="lede">
                  {section.body ? md(section.body) : null}
                </p>
              ))}
            <div id="tool" className="console">
              <LoudnessNormalizerTool />
            </div>
          </div>
          {content.sections
            .filter((section) => section.id !== "tool")
            .map((section) => (
              <section key={section.id} id={section.id} className="section" aria-labelledby={`${section.id}-title`}>
                <h2 id={`${section.id}-title`}>{section.title}</h2>
                {section.body ? <p className="prose-p">{md(section.body)}</p> : null}
              </section>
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
          <section className="section closing" aria-label="Also try">
            <p className="prose-p">
              Want maximum volume instead of a target level?{" "}
              <Link href="/make-audio-louder/">Make audio louder online</Link>.
              {" "}Comparing a tab add-on with a file tool?{" "}
              <Link href="/extension-or-online/">volume booster extension</Link>.
            </p>
          </section>
        </article>
      </main>
      <SiteFooter />
    </>
  );
}
