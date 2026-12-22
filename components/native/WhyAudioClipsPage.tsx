import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { md } from "@/components/site/md";
import type { NativeRouteProps } from "./registry";

type Step = string | { title?: string; body?: string };
type SectionImage = { src: string; alt?: string; credit?: string; sourceUrl?: string };

/** What Is Audio Clipping — the guide that earns trust in the limiter, then hands the file to the tool. */
export default function WhyAudioClipsPage({ content }: NativeRouteProps) {
  const clipImage = (
    content.sections.find((s) => s.id === "boost-without-clipping") as
      | { image?: SectionImage }
      | undefined
  )?.image;

  return (
    <>
      <SiteHeader />
      <main id="main" className="shell">
        <div className="hero">
          <h1>{content.h1}</h1>
          <p className="lede">{md(content.heroText)}</p>
        </div>
        {content.sections.map((section) => {
          const steps = ((section as { steps?: Step[] }).steps ?? []) as Step[];
          const items = section.items ?? [];
          const inner = (
            <>
              <h2 id={`${section.id}-title`}>{section.title}</h2>
              {section.body ? <p className="prose-p">{md(section.body)}</p> : null}
              {steps.length ? (
                <ol className="steps">
                  {steps.map((step, i) => (
                    <li key={i}>
                      {typeof step === "string" ? (
                        step
                      ) : (
                        <>
                          {step.title ? <strong>{step.title} </strong> : null}
                          {step.body ?? ""}
                        </>
                      )}
                    </li>
                  ))}
                </ol>
              ) : null}
              {items.length ? (
                <ul className="point-list">
                  {items.map((item, index) => (
                    <li key={item.title ?? index}>
                      {item.title ? <strong>{item.title}</strong> : null}
                      {item.title && item.body ? " " : null}
                      {item.body ? <span>{md(item.body)}</span> : null}
                    </li>
                  ))}
                </ul>
              ) : null}
            </>
          );
          if (section.id === "how-to-tell" && clipImage) {
            return (
              <div key={section.id} className="media-row">
                <section id={section.id} className="section" aria-labelledby={`${section.id}-title`}>
                  {inner}
                </section>
                <figure className="framed-photo row-photo">
                  <img
                    src={clipImage.src}
                    alt={clipImage.alt ?? ""}
                    width={1820}
                    height={1300}
                    loading="lazy"
                  />
                  <figcaption className="photo-credit">
                    <a href={clipImage.sourceUrl} rel="noopener noreferrer nofollow">
                      {clipImage.credit}
                    </a>
                  </figcaption>
                </figure>
              </div>
            );
          }
          if (section.id === "hearing-safety") {
            return (
              <aside key={section.id} id={section.id} className="alert-band" aria-labelledby={`${section.id}-title`}>
                <h2 id={`${section.id}-title`}>{section.title}</h2>
                <p>{md(section.body)}</p>
              </aside>
            );
          }
          return (
            <section key={section.id} id={section.id} className="section" aria-labelledby={`${section.id}-title`}>
              {inner}
            </section>
          );
        })}
        {content.faq?.length ? (
          <section className="section" aria-labelledby="faq-title">
            <h2 id="faq-title">Questions about audio clipping</h2>
            <div className="faq">
              {content.faq.map((qa) => (
                <details key={qa.question}>
                  <summary>{qa.question}</summary>
                  <p>{md(qa.answer)}</p>
                </details>
              ))}
            </div>
          </section>
        ) : null}
        <section className="section closing" aria-label="Back to the tool">
          <p className="closing-action">
            <a className="text-link" href="/">
              Boost a file now
            </a>
          </p>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
