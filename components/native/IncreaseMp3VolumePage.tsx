"use client";

import { Fragment } from "react";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { md } from "@/components/site/md";
import Link from "next/link";
import VolumeBoosterTool from "./VolumeBoosterTool";
import { uiStringsFor } from "@/lib/ui-strings";
import type { NativeRouteProps } from "./registry";

/** Increase MP3 Volume: the same boost console preset for an MP3 file
 * (MP3 in, MP3 out). The page renders the approved content in order —
 * sections with their prose, steps, point lists and tables — then the FAQ,
 * the content's own cross-links, and one action back to the tool. */
export default function IncreaseMp3VolumePage({ content }: NativeRouteProps) {
  return (
    <>
      <SiteHeader />
      <main id="main" className="shell">
        <article>
          <div className="top">
            <div className="hero">
              <h1>{content.h1}</h1>
            </div>
            <div id="tool" className="tool-anchor" data-tool="volume-booster">
              <VolumeBoosterTool t={uiStringsFor("en")} />
            </div>
            <p className="lede">{md(content.heroText)}</p>
          </div>
          {content.sections.map((section) => (
            <Fragment key={section.id}>
              <section id={section.id} className="section" aria-labelledby={`${section.id}-title`}>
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
                        {item.title ? <strong className="ss-point-title">{item.title}</strong> : null}
                        {item.title && item.body ? ": " : null}
                        {item.body ? <span>{md(item.body)}</span> : null}
                      </li>
                    ))}
                  </ul>
                ) : null}
                {section.table ? (
                  <table className="target-table">
                    {section.table.caption ? <caption>{section.table.caption}</caption> : null}
                    <thead>
                      <tr>
                        {section.table.columns.map((column) => (
                          <th key={column} scope="col">
                            {column}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {section.table.rows.map((row, rowIndex) => (
                        <tr key={rowIndex}>
                          {row.cells.map((cell, cellIndex) =>
                            cellIndex === 0 ? (
                              <th key={cellIndex} scope="row">
                                {cell}
                              </th>
                            ) : (
                              <td key={cellIndex}>{md(cell)}</td>
                            ),
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : null}
              </section>
            </Fragment>
          ))}
          {content.faq?.length ? (
            <section className="section" aria-labelledby="faq-title">
              <h2 id="faq-title">Questions about increasing MP3 volume</h2>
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
          {content.ctas?.length ? (
            <section className="section closing" aria-label="Related guide">
              <p className="prose-p">
                {content.ctas.map((cta) => (
                  <Link key={cta.href} href={cta.href}>
                    {cta.label}
                  </Link>
                ))}
              </p>
            </section>
          ) : null}
          <section className="section closing" aria-label="Back to the tool">
            <p className="closing-action">
              <a className="btn-primary" href="#tool">
                Choose a file first
              </a>
            </p>
          </section>
        </article>
      </main>
      <SiteFooter />
    </>
  );
}
