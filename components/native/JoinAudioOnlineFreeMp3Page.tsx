import Link from "next/link";

import { Cards, Faq } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { md } from "@/components/site/md";
import { uiStringsFor } from "@/lib/ui-strings";
import type { NativeRouteProps } from "./registry";

// The join-audio-online-free-mp3 guide: a content page in the join family's
// shape — one h1 and lede, then the content sections in the array's order,
// the FAQ, and the closing section with the page's two actions. No tool
// renders here: the joiner lives on the homepage, so every link on this page
// hands the reader to it or to a sibling guide. Sections render by mapping
// content.sections — the only per-structure branches are the array shapes a
// section may carry (steps render as the how-to list, items render as
// cards), never a hard-coded section id.

type Item = { title?: string; body?: string };

const itemsOf = (section: unknown): { title: string; body: string }[] =>
  ((section as { items?: Item[] }).items ?? []).filter(
    (item): item is { title: string; body: string } =>
      Boolean(item.title && item.body),
  );

function paragraphs(body: string | undefined): string[] {
  return body
    ? body
        .split(/\n\n+/)
        .map((p) => p.trim())
        .filter(Boolean)
    : [];
}

export default function JoinAudioOnlineFreeMp3Page({ content }: NativeRouteProps) {
  const t = uiStringsFor("en");
  const closing = content.sections[content.sections.length - 1];
  const body = content.sections.slice(0, -1);

  return (
    <>
      <SiteHeader />
      <main id="main" className="shell guide">
        <div className="top">
          <div className="hero">
            <h1>{content.h1}</h1>
          </div>
          <p className="lede">{md(content.heroText)}</p>
        </div>
        {body.map((section) => (
          <section
            key={section.id}
            id={section.id}
            className="section"
            aria-labelledby={`${section.id}-title`}
          >
            <h2 id={`${section.id}-title`}>{section.title}</h2>
            {paragraphs(section.body).map((p, i) => (
              <p key={i} className="prose-p">
                {md(p)}
              </p>
            ))}
            {section.steps?.length ? (
              <ol className="steps">
                {section.steps.map((step, i) => (
                  <li key={i}>
                    <span className="step-num" aria-hidden="true">
                      {i + 1}
                    </span>
                    <span>
                      <strong>{step.title}</strong> — {md(step.body)}
                    </span>
                  </li>
                ))}
              </ol>
            ) : null}
            {itemsOf(section).length ? (
              <Cards>
                {itemsOf(section).map((item, i) => (
                  <article key={i}>
                    <h3>{item.title}</h3>
                    <p>{md(item.body)}</p>
                  </article>
                ))}
              </Cards>
            ) : null}
          </section>
        ))}
        {content.faq?.length ? (
          <section id="faq" className="section" aria-labelledby="faq-title">
            <h2 id="faq-title">{t.faqTitle}</h2>
            <Faq items={content.faq} />
          </section>
        ) : null}
        {closing ? (
          <section
            id={closing.id}
            className="section closing"
            aria-labelledby={`${closing.id}-title`}
          >
            <h2 id={`${closing.id}-title`}>{closing.title}</h2>
            {paragraphs(closing.body).map((p, i) => (
              <p key={i} className="prose-p">
                {md(p)}
              </p>
            ))}
            <div className="cta-row">
              {(content.ctas ?? []).map((cta, i) => (
                <Link
                  key={i}
                  className={i === 0 ? "btn btn-primary" : "btn btn-ghost"}
                  href={cta.href}
                >
                  {cta.label}
                </Link>
              ))}
            </div>
          </section>
        ) : null}
      </main>
      <SiteFooter />
    </>
  );
}
