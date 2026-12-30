import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { md } from "@/components/site/md";
import ContactForm from "./ContactForm";
import { siteConfig } from "@/lib/site-config";
import type { NativeRouteProps } from "./registry";
import type { PageTable } from "../../lib/content";

/** Contact: the form where the eye lands, the email beside it. */
export default function ContactPage({ content }: NativeRouteProps) {
  return (
    <>
      <SiteHeader />
      <main id="main" className="shell read">
        <article className="read">
        <div className="hero">
          <h1>{content.h1}</h1>
          <p className="lede">{md(content.heroText)}</p>
        </div>
        <div className="split contact-split">
          <section id="form" className="section" aria-labelledby="form-title">
            <h2 id="form-title">Send a message</h2>
            <ContactForm action="/api/_site/contact" />
          </section>
          <aside className="section contact-aside" aria-label="Other ways to reach us">
            <h2>Email</h2>
            <p className="prose-p">
              <a href={`mailto:${siteConfig.contactEmail}`}>{siteConfig.contactEmail}</a>
            </p>
          </aside>
        </div>
        {content.sections.map((section) => (
          <section key={section.id} id={section.id} aria-labelledby={`${section.id}-title`} className="section">
            <h2 id={`${section.id}-title`}>{section.title}</h2>
            {section.body ? <p className="prose-p">{md(section.body)}</p> : null}
            {section.table ? <ContactTable table={section.table} /> : null}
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

// The "what helps most" table: shared table-wrap and ss-scroll classes, the
// same markup shape the home page's ContentTable renders.
function ContactTable({ table }: { table: PageTable }) {
  const rows = (table.rows ?? []) as Array<{ cells?: string[] } | string[]>;
  const cells = (row: { cells?: string[] } | string[]): string[] =>
    Array.isArray(row) ? (row as string[]) : (row.cells ?? []);
  return (
    <figure className="table-wrap ss-scroll">
      <table className="boost-table">
        {table.caption ? <caption>{table.caption}</caption> : null}
        {table.columns?.length ? (
          <thead>
            <tr>
              {table.columns.map((column, i) => (
                <th key={i} scope="col">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
        ) : null}
        <tbody>
          {rows.map((row, i) => {
            const cs = cells(row);
            return (
              <tr key={i}>
                <th scope="row">{cs[0]}</th>
                {cs.slice(1).map((cell, j) => (
                  <td key={j}>{cell}</td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </figure>
  );
}
