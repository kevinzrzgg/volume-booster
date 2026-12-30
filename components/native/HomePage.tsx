import Link from "next/link";

import { Section } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { md } from "@/components/site/md";
import VolumeBoosterTool from "./VolumeBoosterTool";
import { uiStringsFor } from "@/lib/ui-strings";
import type { NativeRouteProps } from "./registry";
import type { PageTable } from "../../lib/content";

// The home page (comp: the console is the first screen under one headline
// line; the short answer sits under the tool; then the content sections in
// the array's order, the FAQ, and the closing action anchored back to the
// tool). Sections render by mapping content.sections — never by id.

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function formatDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

export default function HomePage({ content }: NativeRouteProps) {
  const t = uiStringsFor("en");
  const cta = content.ctas?.[0];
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
          <div id="boost-tool" className="tool-anchor" data-tool="volume-booster">
            <VolumeBoosterTool t={t} />
          </div>
          <p className="lede">{md(content.heroText)}</p>
        </div>
        {body.map((section) =>
          // "How it works" composes as a kit Section: its pipeline figure is
          // the aside beside the prose, so no reading column stands alone.
          section.id === "how-it-works" ? (
            <Section
              key={section.id}
              id={section.id}
              title={section.title}
              aside={<BoostPathFigure />}
            >
              {section.body ? <p className="prose-p">{md(section.body)}</p> : null}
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
            </Section>
          ) : (
            <section
              key={section.id}
              id={section.id}
              className="section"
              aria-labelledby={`${section.id}-title`}
            >
              <h2 id={`${section.id}-title`}>{section.title}</h2>
              {section.body ? <p className="prose-p">{md(section.body)}</p> : null}
              {section.table ? <ContentTable table={section.table} /> : null}
            </section>
          ),
        )}
        {content.faq?.length ? (
          <section id="faq" className="section" aria-labelledby="faq-title">
            <h2 id="faq-title">{t.faqTitle}</h2>
            <div className="faq">
              {content.faq.map((item, i) => (
                <details key={i} open={i === 0 || undefined}>
                  <summary>{item.question}</summary>
                  <p>{md(item.answer)}</p>
                </details>
              ))}
            </div>
          </section>
        ) : null}
        {closing ? (
          <section
            id={closing.id}
            className="section closing"
            aria-labelledby={`${closing.id}-title`}
          >
            <h2 id={`${closing.id}-title`}>{closing.title}</h2>
            {closing.body ? <p className="prose-p">{md(closing.body)}</p> : null}
            {cta ? (
              <Link className="btn btn-primary" href="#boost-tool">
                {cta.label}
              </Link>
            ) : null}
          </section>
        ) : null}
      </main>
      <SiteFooter />
    </>
  );
}

// The pipeline figure: four plain nodes, the order a boost actually runs in.
function BoostPathFigure() {
  const nodes = ["Add the file", "Read the peak", "Apply the gain", "Save MP3 or WAV"];
  return (
    <figure className="boost-path">
      <ol>
        {nodes.map((node, i) => (
          <li key={node}>
            <span className="bp-num" aria-hidden="true">
              {i + 1}
            </span>
            <span>{node}</span>
          </li>
        ))}
      </ol>
      <figcaption>From a quiet original to a louder master — every step runs on this page.</figcaption>
    </figure>
  );
}

// The formats-and-limits table renders the content table verbatim, with the
// checked date stated once beside it as a <time>.
function ContentTable({ table }: { table: PageTable }) {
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
      {table.lastCheckedAt ? (
        <figcaption className="table-note">
          {t.tableNote} <time dateTime={table.lastCheckedAt}>{formatDate(table.lastCheckedAt)}</time>.
        </figcaption>
      ) : null}
    </figure>
  );
}

const t = uiStringsFor("en");
