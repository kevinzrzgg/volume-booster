"use client";

import Link from "next/link";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { md } from "@/components/site/md";
import { uiStringsFor } from "@/lib/ui-strings";
import VolumeBoosterTool from "./VolumeBoosterTool";
import type { NativeRouteProps } from "./registry";

/** Extension or online: the honest comparison page. Content only — the same
 * header, footer, type and section components as the site's other guides. */
export default function ExtensionOrOnlinePage({ content }: NativeRouteProps) {
  const t = uiStringsFor("en");
  return (
    <>
      <SiteHeader />
      <main id="main" className="shell guide">
        <article className="guide">
          <div className="top">
            <div className="hero">
              <h1>{content.h1}</h1>
            </div>
            <p className="lede">{md(content.heroText)}</p>
            <div id="tool" className="tool-anchor" data-tool="volume-booster">
              <VolumeBoosterTool t={t} />
            </div>
          </div>
          {content.sections.map((section) => (
            <section key={section.id} id={section.id} className="section" aria-labelledby={`${section.id}-title`}>
              <h2 id={`${section.id}-title`}>{section.title}</h2>
              {section.body ? <p className="prose-p">{md(section.body)}</p> : null}
              {section.table ? <ComparisonTable table={section.table} /> : null}
              {section.id === "what-an-extension-changes" ? <ExtensionVsFileFigure /> : null}
              {section.id === "device-slider" ? <SliderVsFileTable /> : null}
              {section.items?.length ? (
                <ul className="point-list">
                  {section.items.map((item) => (
                    <li key={item.title}>
                      {item.title ? <strong>{item.title}</strong> : null}
                      {item.title ? " — " : null}{md(item.body)}
                    </li>
                  ))}
                </ul>
              ) : null}
            </section>
          ))}
          {content.faq?.length ? (
            <section className="section" aria-labelledby="faq-title">
              <h2 id="faq-title">Questions about extensions and the online tool</h2>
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
          <section className="section closing" id="boost" aria-label="Boost a file">
            <p className="prose-p">
              The volume booster online is on this page. Choose the file in the tool above and download a louder copy, with the limiter on, without maxing the device volume.
            </p>
            <p className="closing-action">
              <Link className="btn-primary" href="#tool">
                Boost the file on this page
              </Link>
            </p>
          </section>
        </article>
      </main>
      <SiteFooter />
    </>
  );
}

/** The approved comparison table: rows keep the source each cell was read
 * from as a link on the option's name, so the claim has its evidence. */
function ComparisonTable({
  table,
}: {
  table: NonNullable<NativeRouteProps["content"]["sections"][number]["table"]>;
}) {
  return (
    <div className="ss-scroll">
      <table className="boost-table">
        <caption>{table.caption}</caption>
        <thead>
          <tr>
            {table.columns.map((column) => (
              <th key={column} scope="col">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row) => (
            <tr key={row.cells[0]}>
              <th scope="row">
                {row.sourceUrl ? (
                  <a href={row.sourceUrl} target="_blank" rel="noopener nofollow">
                    {row.cells[0]}
                  </a>
                ) : (
                  row.cells[0]
                )}
              </th>
              {row.cells.slice(1).map((cell, index) => (
                <td key={index}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Playback boost versus a louder file, drawn so the comparison is not only prose. */
function ExtensionVsFileFigure() {
  return (
    <figure className="boost-path" aria-label="An extension changes tab playback only; the online tool changes the file">
      <svg viewBox="0 0 520 88" role="img" focusable="false" aria-hidden="true">
        <rect x="0" y="8" width="220" height="64" rx="8" className="bp-box" />
        <text x="110" y="34" textAnchor="middle" className="bp-label">Extension</text>
        <text x="110" y="54" textAnchor="middle" className="bp-label">tab playback only</text>
        <line x1="236" y1="40" x2="284" y2="40" className="bp-arrow" />
        <rect x="300" y="8" width="220" height="64" rx="8" className="bp-box" />
        <text x="410" y="34" textAnchor="middle" className="bp-label">Online tool</text>
        <text x="410" y="54" textAnchor="middle" className="bp-label">louder file to keep</text>
      </svg>
      <figcaption>An extension raises what the tab is playing. This page raises the file itself.</figcaption>
    </figure>
  );
}

function SliderVsFileTable() {
  const rows = [
    ["Device slider at max", "Opens the amplifier; the recording stays quiet"],
    ["Extension on the tab", "Louder only while that tab plays"],
    ["File boost on this page", "The download is louder, limiter holds the peaks"],
  ];
  return (
    <div className="ss-scroll">
      <table className="boost-table">
        <caption>What each kind of louder actually changes</caption>
        <thead>
          <tr>
            <th scope="col">Control</th>
            <th scope="col">What gets louder</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([control, what]) => (
            <tr key={control}>
              <th scope="row">{control}</th>
              <td>{what}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
