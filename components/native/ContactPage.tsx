import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { md } from "@/components/site/md";
import ContactForm from "./ContactForm";
import { siteConfig } from "@/lib/site-config";
import type { NativeRouteProps } from "./registry";

/** Contact: the form where the eye lands, what to write about beside it,
 * and what we cannot help with below — the contact page's drawing order. */
export default function ContactPage({ content }: NativeRouteProps) {
  const about = content.sections.find((section) => section.id === "what-to-write-about");
  const rest = content.sections.filter((section) => section.id !== "what-to-write-about");
  return (
    <>
      <SiteHeader />
      <main id="main" className="shell">
        <article>
          <div className="hero">
            <h1>{content.h1}</h1>
            <p className="lede">{md(content.heroText)}</p>
          </div>
          <div className="split contact-split">
            <section id="form" className="section" aria-labelledby="form-title">
              <h2 id="form-title">Send a message</h2>
              <ContactForm action="/api/_site/contact" />
            </section>
            <aside id={about?.id} className="section contact-aside" aria-labelledby={about ? `${about.id}-title` : "contact-aside-title"}>
              {about ? (
                <>
                  <h2 id={`${about.id}-title`}>{about.title}</h2>
                  {about.body ? <p className="prose-p">{md(about.body)}</p> : null}
                  {about.items?.length ? (
                    <ul className="point-list">
                      {about.items.map((item, index) => (
                        <li key={item.title ?? index}>
                          {item.title ? <strong>{item.title}</strong> : null}
                          {item.title && item.body ? " " : null}
                          {item.body ? <span>{md(item.body)}</span> : null}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </>
              ) : null}
              <p className="prose-p">
                Prefer email? <a href={`mailto:${siteConfig.contactEmail}`}>{siteConfig.contactEmail}</a> reaches the same
                inbox.
              </p>
            </aside>
          </div>
          {rest.map((section) => (
            <section key={section.id} id={section.id} aria-labelledby={`${section.id}-title`} className="section">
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
          ))}
        </article>
      </main>
      <SiteFooter />
    </>
  );
}
