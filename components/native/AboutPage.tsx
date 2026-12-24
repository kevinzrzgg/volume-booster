import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { md } from "@/components/site/md";
import type { NativeRouteProps } from "./registry";

/** About: who runs the tool, how it works in the browser, what it does not do. */
export default function AboutPage({ content }: NativeRouteProps) {
  return (
    <>
      <SiteHeader />
      <main id="main" className="shell read">
        <article className="read">
        <div className="hero">
          <h1>{content.h1}</h1>
          <p className="lede">{md(content.heroText)}</p>
        </div>
        {content.sections.map((section) => (
          <section key={section.id} id={section.id} className="section" aria-labelledby={`${section.id}-title`}>
            <h2 id={`${section.id}-title`}>{section.title}</h2>
            {section.body ? <p className="prose-p">{md(section.body)}</p> : null}
            {section.steps?.length ? (
              <ol className="steps">
                {section.steps.map((step, index) => (
                  <li key={step.title ?? index}>
                    <strong>{step.title}</strong>
                    {step.body ? <span>{md(step.body)}</span> : null}
                  </li>
                ))}
              </ol>
            ) : null}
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
        ))}
        <section className="section closing" aria-label="Back to the tool">
          <p className="closing-action">
            <a className="btn-primary" href="/">
              Boost a file now
            </a>
          </p>
        </section>
        </article>
      </main>
      <SiteFooter />
    </>
  );
}
