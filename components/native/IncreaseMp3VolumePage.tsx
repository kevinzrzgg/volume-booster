import Link from "next/link";

import { Cards, Faq, Section } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { md } from "@/components/site/md";
import { uiStringsFor } from "@/lib/ui-strings";
import type { NativeRouteProps } from "./registry";

// The increase-MP3-volume guide: a content page in the join page's family —
// one h1 and lede, then the content sections in the array's order, the FAQ,
// and the one closing section rendered once by its stable id with the page's
// two actions. Sections render by mapping content.sections — never by id,
// except the two that carry their own structures: the why-quiet photograph
// (the media plan binds it to that section) and the steps and worked-example
// items. This page sells nothing and collects nothing: it is a guide.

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

export default function IncreaseMp3VolumePage({ content }: NativeRouteProps) {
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
        {body.map((section) =>
          section.id === "why-quiet" ? (
            <Section
              key={section.id}
              id={section.id}
              title={section.title}
              aside={<QuietFigure />}
            >
              {paragraphs(section.body).map((p, i) => (
                <p key={i} className="prose-p">
                  {md(p)}
                </p>
              ))}
            </Section>
          ) : (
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
              {section.id === "steps" && itemsOf(section).length ? (
                <ol className="steps">
                  {itemsOf(section).map((item, i) => (
                    <li key={i}>
                      <span className="step-num" aria-hidden="true">
                        {i + 1}
                      </span>
                      <span>
                        <strong>{item.title}</strong> — {md(item.body)}
                      </span>
                    </li>
                  ))}
                </ol>
              ) : null}
              {section.id === "worked-example" && itemsOf(section).length ? (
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
          ),
        )}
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

// The why-quiet photograph, bound to this section by the media plan.
function QuietFigure() {
  return (
    <figure className="photo-figure">
      <img
        src="/images/headphones-laptop.png"
        alt="Over-ear headphones beside an open laptop on a wooden desk"
        loading="lazy"
        width={1300}
        height={867}
      />
      <figcaption>
        The desk moment: a lecture file that is too quiet through the
        headphones.
      </figcaption>
    </figure>
  );
}
