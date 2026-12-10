import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { md } from "@/components/site/md";
import Link from "next/link";
import type { NativeRouteProps } from "./registry";

/** Make Audio Louder: the guide. It teaches the task and hands the reader to
 * the tool, which lives in one place on the homepage (/#tool). */
export default function MakeAudioLouderPage({ content }: NativeRouteProps) {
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
              <div className="cta-row">
                <Link className="btn-primary" href="/#tool">
                  Choose a file first
                </Link>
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
          <p className="prose-p">
            Quiet <em>video</em> instead of a quiet audio file? The{" "}
            <Link href="/video-volume-booster/">video volume booster</Link> raises an MP4 or WebM's
            sound track in your browser the same way.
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
        <section className="section closing" aria-label="Start boosting">
          <p className="prose-p">Convinced? Pick a file and hear the louder result before you download it.</p>
          <div className="cta-row">
            <Link className="btn-primary" href="/#tool">
              Choose a file first
            </Link>
          </div>
        </section>
        </article>
      </main>
      <SiteFooter />
    </>
  );
}
