import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { md } from "@/components/site/md";
import Link from "next/link";
import VolumeBoosterTool from "./VolumeBoosterTool";
import { uiStringsFor } from "@/lib/ui-strings";
import type { NativeRouteProps } from "./registry";

/** Make Audio Louder: the on-device gain + limiter engine, preset for making quiet files louder. */
export default function MakeAudioLouderPage({ content }: NativeRouteProps) {
  const t = uiStringsFor("en");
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
            {section.id === "tool" ? (
              <div className="console" data-tool="volume-booster">
                <VolumeBoosterTool t={t} />
              </div>
            ) : null}
            {section.items?.length ? (
              <ol className="point-list">
                {section.items.map((item) => (
                  <li key={item.title}>
                    <strong>{item.title}</strong> — {md(item.body)}
                  </li>
                ))}
              </ol>
            ) : null}
          </section>
        ))}
        <section className="section closing" aria-label="Related page">
          <p className="prose-p">
            Deciding between a browser extension and an online tool?{" "}
            <Link href="/extension-or-online/">Volume Booster extension or online tool</Link> compares both.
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
