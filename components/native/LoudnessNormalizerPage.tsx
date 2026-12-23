"use client";

import { Fragment } from "react";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { md } from "@/components/site/md";
import Link from "next/link";
import LoudnessNormalizerTool from "./LoudnessNormalizerTool";
import { uiStringsFor } from "@/lib/ui-strings";
import type { NativeRouteProps } from "./registry";

/** The tool's own peak meter, re-drawn as a headroom diagram: gain slides the peak toward the ceiling; the limiter holds it. */
function HeadroomDiagram() {
  return (
    <figure
      className="level-diagram"
      role="img"
      aria-label="Diagram of headroom: as gain rises the file's loudest peak climbs toward the 0 dBFS ceiling, and the limiter holds it just below so nothing clips."
    >
      <div className="meter" aria-hidden="true">
        {Array.from({ length: 12 }, (_, i) => (
          <i key={i} className={i < 7 ? "seg lit" : i < 9 ? "seg lit hot" : undefined} />
        ))}
        <span className="safe-mark" style={{ left: "calc(100% - 4px)" }} />
      </div>
      <figcaption aria-hidden="true">
        <span>original peak</span>
        <span>limiter takes over</span>
        <span>0 dBFS ceiling</span>
      </figcaption>
    </figure>
  );
}

// Growth copy (strat-2026-12-13-cdaefc11): extra sections after the approved page copy, before the FAQ.
const targetRows: [string, string][] = [
  ["−14 LUFS", "YouTube and the podcast platforms that expect that level — the LUFS for YouTube playback and podcast delivery."],
  ["−16 LUFS", "Spoken audio in general: a good loudness normalization target for voice recordings shared across platforms."],
  ["−23 LUFS", "Broadcast delivery (EBU R128), where generous headroom is part of the spec."],
];

/** Splits the approved "next" paragraph into scannable items at its sentence boundaries (text unchanged). */
function splitNext(body: string): string[] {
  return body.split(/(?<=\.)\s+(?=If you'd rather|To understand|Quiet video)/);
}

/** Loudness normalizer: measure LUFS, pick a target, download — on this page. */
export default function LoudnessNormalizerPage({ content }: NativeRouteProps) {
  return (
    <>
      <SiteHeader />
      <main id="main" className="shell">
        <article>
          <div className="top">
            <div className="hero">
              <h1>{content.h1}</h1>
            </div>
            <p className="lede">{md(content.heroText)}</p>
            {content.sections
              .filter((section) => section.id === "tool")
              .map((section) => (
                <p key={section.id} className="lede">
                  {section.body ? md(section.body) : null}
                </p>
              ))}
            <p className="lede">
              The on-page normalization engine: measure LUFS in your browser, apply the gain your
              target needs, watch the limiter warning before a peak would clip, and download — the
              file never leaves your device.
            </p>
            <div id="tool" className="console">
              <LoudnessNormalizerTool t={uiStringsFor("en")} />
            </div>
          </div>
          {content.sections
            .filter((section) => section.id !== "tool")
            .map((section) => (
              <Fragment key={section.id}>
                <section id={section.id} className="section" aria-labelledby={`${section.id}-title`}>
                  <h2 id={`${section.id}-title`}>{section.title}</h2>
                  {section.id === "next" ? (
                    <ul className="point-list">
                      {splitNext(section.body ?? "").map((chunk, index) => (
                        <li key={index}><span>{md(chunk)}</span></li>
                      ))}
                    </ul>
                  ) : section.body ? (
                    <p className="prose-p">{md(section.body)}</p>
                  ) : null}
                </section>
                {section.id === "no-clipping" ? <HeadroomDiagram /> : null}
              </Fragment>
            ))}

          <section className="section" aria-labelledby="pick-target-title">
            <h2 id="pick-target-title">Which target should you pick? −14 / −16 / −23</h2>
            <p className="prose-p">
              A loudness normalization target is the level you want the file to land at, and the
              three presets cover nearly every destination. Pick −14 LUFS when you upload to
              YouTube or deliver a podcast feed that expects that level — that is the LUFS for
              YouTube and the LUFS for podcast delivery. Pick −16 LUFS for spoken audio in
              general, and −23 LUFS when the file is headed for broadcast. Unsure? −16 is the
              safe default, and the tool warns you before a target would cost you headroom.
            </p>
            <table className="target-table">
              <thead>
                <tr>
                  <th scope="col">Target</th>
                  <th scope="col">Pick it for</th>
                </tr>
              </thead>
              <tbody>
                {targetRows.map(([target, why]) => (
                  <tr key={target}>
                    <th scope="row">{target}</th>
                    <td>{why}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section className="section" aria-labelledby="lufs-plain-title">
            <h2 id="lufs-plain-title">What LUFS measures, in plain terms</h2>
            <p className="prose-p">
              LUFS (Loudness Units, Full Scale) measures loudness the way ears hear it, averaged
              over the whole file, instead of the instantaneous peak a waveform shows. Two files
              can share the same peak and still land several units apart in LUFS — a spoken track
              with pauses reads quieter than dense music at the same peaks. That is why the tool
              measures your file's LUFS first and only then computes the gain needed to reach the
              target you picked.
            </p>
          </section>

          <section className="section" aria-labelledby="normalize-vs-compress-title">
            <h2 id="normalize-vs-compress-title">Normalize vs. compress: two different jobs</h2>
            <p className="prose-p">
              Normalization moves the file's overall level to a target; compression narrows the
              distance between the quiet and loud parts of a recording. They are often confused
              because both seem to "even out" audio. If a recording jumps between a soft voice and
              a loud laugh, that is dynamics, and compression is the tool for it. Normalization
              answers a different question: how loud is the file overall, and how much gain brings
              it to the level you chose?
            </p>
          </section>

          <section className="section" aria-labelledby="several-files-title">
            <h2 id="several-files-title">Making several files sit at the same level</h2>
            <p className="prose-p">
              Normalize one file, then repeat with the same target — that is the whole trick.
              Because the engine measures each file's own LUFS and computes the gain per file,
              normalizing a batch of episodes at one target lands them at a consistent level, even
              if the originals were recorded weeks apart on different gear. Load each episode,
              keep the target, download: the files that come out all sit at the level you aimed
              for.
            </p>
          </section>

          <section className="section" aria-labelledby="faq-quality-title">
            <h2 id="faq-quality-title">FAQ: does normalization change sound quality?</h2>
            <p className="prose-p">
              No — normalization changes the level, not the recording. The samples are scaled by
              one fixed gain; there is no re-encoding of the sound and no filtering. The one thing
              that could hurt quality is clipping, and the limiter prevents the target from
              pushing peaks past the ceiling, so the download keeps the sound it came in with —
              just at the level you asked for.
            </p>
          </section>

          <section className="section" aria-labelledby="faq-video-audio-title">
            <h2 id="faq-video-audio-title">FAQ: can I normalize the audio inside a video?</h2>
            <p className="prose-p">
              Yes — you can normalize video audio the same way as a music file. Drop in an MP4 or
              WebM and the engine works on the sound track: it measures the video's LUFS, applies
              the gain to your target, and hands the file back with the picture untouched and the
              audio sitting at the level you chose.
            </p>
          </section>

          {content.faq?.length ? (
            <section className="section" aria-labelledby="faq-title">
              <h2 id="faq-title">Questions about the loudness normalizer</h2>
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
          <section className="section closing" aria-label="Also try">
            <p className="prose-p">
              Want maximum volume instead of a target level?{" "}
              <Link href="/make-audio-louder/">Make audio louder online</Link>. Comparing a tab
              add-on with a file tool? The{" "}
              <Link href="/extension-or-online/">volume booster extension</Link> comparison walks
              through both.
            </p>
          </section>
        </article>
      </main>
      <SiteFooter />
    </>
  );
}
