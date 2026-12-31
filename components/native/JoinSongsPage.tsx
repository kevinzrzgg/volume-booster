import Link from "next/link";

import { Faq, Section } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { md } from "@/components/site/md";
import JoinSongsTool from "./JoinSongsTool";
import { uiStringsFor } from "@/lib/ui-strings";
import type { NativeRouteProps } from "./registry";
import type { PageTable } from "../../lib/content";

// The join page (comp: the two-slot joiner is the first screen under one
// headline line; the short answer sits under the tool; then the content
// sections in the array's order, the FAQ, and the closing action anchored
// back to the tool). Sections render by mapping content.sections — never by
// id. No checkout control anywhere: the tool and the page stay free.

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function formatDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

export default function JoinSongsPage({ content }: NativeRouteProps) {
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
          <div id="join-tool" className="tool-anchor" data-tool="join-mp3-songs">
            <JoinSongsTool />
          </div>
          <p className="lede">{md(content.heroText)}</p>
        </div>
        {body.map((section) =>
          // The join figure leads inside the reading column, above the prose
          // and steps, so no mostly-empty aside column is set aside beside
          // them.
          section.id === "how-to-join" ? (
            <Section
              key={section.id}
              id={section.id}
              title={section.title}
            >
              <JoinPathFigure />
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
            {closing.body ? <p className="prose-p">{md(closing.body)}</p> : null}
            {cta ? (
              <Link className="btn btn-primary" href="#join-tool">
                {cta.label}
              </Link>
            ) : null}
            <p className="prose-p">
              Joined your file and want it louder? Read{" "}
              <Link href="/increase-mp3-volume/">how to increase MP3 volume</Link>{" "}
              next.
            </p>
          </section>
        ) : null}
      </main>
      <SiteFooter />
    </>
  );
}

// The join pipeline figure: the order a join actually runs in.
function JoinPathFigure() {
  const nodes = ["Add song 1", "Add song 2", "Join end to end", "Save MP3 or WAV"];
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
      <figcaption>From two separate songs to one file — every step runs on this page.</figcaption>
    </figure>
  );
}

// The formats-and-limits table renders the content table verbatim.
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
          Checked <time dateTime={table.lastCheckedAt}>{formatDate(table.lastCheckedAt)}</time>.
        </figcaption>
      ) : null}
    </figure>
  );
}
