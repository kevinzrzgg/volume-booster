"use client";

import { Fragment } from "react";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { md } from "@/components/site/md";
import Link from "next/link";
import { uiStringsFor } from "@/lib/ui-strings";
import VolumeBoosterTool from "./VolumeBoosterTool";
import type { NativeRouteProps } from "./registry";

/** Splits the approved gain-vs-loudness paragraph into short paragraphs at its sentence boundaries (text unchanged). */
function splitGain(body: string): string[] {
  return body.split(/(?<=\.)\s+(?=Loudness is|The limiter is)/);
}

/** Make audio louder online: the on-page gain engine, embedded — the whole loop happens here. */
export default function MakeAudioLouderPage({ content }: NativeRouteProps) {
  const t = uiStringsFor("en");
  return (
    <>
      <SiteHeader />
      <main id="main" className="shell guide">
        <article>
          <div className="top">
            <div className="hero">
              <h1>{content.h1}</h1>
            </div>
            <p className="lede">{md(content.heroText)}</p>
          </div>
          {content.sections.map((section) => (
            <Fragment key={section.id}>
              <section id={section.id} className="section" aria-labelledby={`${section.id}-title`}>
                <h2 id={`${section.id}-title`}>{section.title}</h2>
                {section.id === "gain-vs-loudness" && section.body ? (
                  splitGain(section.body).map((chunk, index) => (
                    <p key={index} className="prose-p">
                      {md(chunk)}
                    </p>
                  ))
                ) : section.body ? (
                  <p className="prose-p">{md(section.body)}</p>
                ) : null}
                {section.id === "tool" ? (
                  <>
                    <p className="lede">
                      The on-page gain engine: set the gain, watch the peak meter, keep the limiter
                      on, audition the boost, then download — all of it on this page, with the file
                      never leaving your device.
                    </p>
                    <div className="console">
                      <VolumeBoosterTool t={t} />
                    </div>
                  </>
                ) : null}
                {section.id === "gain-vs-loudness" ? (
                  <table className="gain-table">
                    <thead>
                      <tr>
                        <th scope="col">Gain</th>
                        <th scope="col">Decibels</th>
                        <th scope="col">Good for</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <th scope="row">150%</th>
                        <td>≈ +3.5 dB</td>
                        <td>A gentle lift for a recording that is nearly loud enough.</td>
                      </tr>
                      <tr>
                        <th scope="row">200%</th>
                        <td>≈ +6 dB</td>
                        <td>Double the level — the classic starting point.</td>
                      </tr>
                      <tr>
                        <th scope="row">400%</th>
                        <td>≈ +12 dB</td>
                        <td>Very quiet phone recordings that need real headroom spent.</td>
                      </tr>
                      <tr>
                        <th scope="row">600%</th>
                        <td>≈ +16 dB</td>
                        <td>The honest ceiling — beyond it digital audio runs out of room.</td>
                      </tr>
                    </tbody>
                  </table>
                ) : null}
                {section.steps?.length ? (
                  <ol className="steps">
                    {section.steps.map((step, index) => (
                      <li key={step.title ?? index}>
                        <strong>{step.title}</strong>
                        {step.body ? <span>{md(step.body)}</span> : null}
                      </li>
                    ))}
                  </ol>
                ) : section.items?.length ? (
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
            </Fragment>
          ))}

          <section className="section" aria-labelledby="safe-levels-title">
            <h2 id="safe-levels-title">How loud is too loud? Safe listening levels</h2>
            <p className="prose-p">
              Hearing specialists measure a safe listening volume in decibels at the ear, and the
              rule of thumb is simple: about 80 dB for up to 40 hours a week — a full working
              week of listening — keeps the risk low. Every extra 3 dB halves the time you can
              listen safely, so how loud is too loud depends on how long you stay there. Boost a
              file here, then play it back at a comfortable level and judge with your ears, not
              the slider.
            </p>
            <table className="safe-table">
              <thead>
                <tr>
                  <th scope="col">Level at the ear</th>
                  <th scope="col">Safe listening time</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row">80 dB</th>
                  <td>Up to 40 hours a week</td>
                </tr>
                <tr>
                  <th scope="row">83 dB</th>
                  <td>About 20 hours a week</td>
                </tr>
                <tr>
                  <th scope="row">89 dB</th>
                  <td>About 5 hours a week</td>
                </tr>
                <tr>
                  <th scope="row">95 dB and up</th>
                  <td>Minutes, not hours</td>
                </tr>
              </tbody>
            </table>
          </section>

          <section className="section" aria-labelledby="ears-long-title">
            <h2 id="ears-long-title">What long, loud listening does to your ears</h2>
            <p className="prose-p">
              Hearing loss from sound is cumulative: the hair cells in your inner ear do not grow
              back, and can loud volume damage ears permanently — yes, when the exposure is loud
              enough or long enough. Early signs are subtle: a ringing or fullness in the ears
              after a session, sounds that seem muffled the next morning, needing to turn the
              volume up a notch each week to hear the same detail. None of that is a verdict on
              one loud evening, but a pattern of them is the warning to turn things down.
            </p>
          </section>

          <section className="section" aria-labelledby="speakers-title">
            <h2 id="speakers-title">Speakers at high volume: when it really hurts them</h2>
            <p className="prose-p">
              Loud music speaker damage is real but rare at home levels: small speakers pushed to
              their limit for hours can overheat their drivers or tear a cone, which shows up as
              buzzing or a scratchy sound rather than a clean loud one. For your ears the danger
              starts far sooner — a speaker that still sounds clean can already be above the safe
              listening volume a metre away. Give speakers room, keep bass-heavy tracks a notch
              below maximum, and let them rest; the files themselves are never at risk.
            </p>
          </section>

          <section className="section" aria-labelledby="habits-title">
            <h2 id="habits-title">Small habits: test at moderate volume, then raise</h2>
            <p className="prose-p">
              The habit that protects both ears and gear: set the playback to a comfortable
              moderate volume first, listen for a minute, and only then raise it a step at a time
              until it sits right. If you boost a file to maximum and it only sounds right at
              maximum, the recording was too quiet — fix it with gain here rather than living with
              the volume at its limit. Take breaks on long sessions, and if you have to raise
              your voice to talk to someone beside you, the room is too loud.
            </p>
          </section>

          <section className="section" aria-labelledby="faq-damage-title">
            <h2 id="faq-damage-title">FAQ: will boosting damage my file or my gear?</h2>
            <p className="prose-p">
              No. Boosting writes a new copy of the file with the gain applied — the original is
              never touched, and the limiter keeps the loudest peaks below the ceiling, so the
              download comes out clean instead of distorted. Your gear is safe too: a file is
              just data, and the playback volume you choose on your own equipment is what decides
              how hard the speakers work. Boost as much as the peak meter allows, download, and
              listen at whatever volume your ears call comfortable.
            </p>
          </section>

          <section className="section closing" aria-label="Related page">
            <p className="prose-p">
              Deciding between a browser extension and an online tool? The{" "}
              <Link href="/extension-or-online/">volume booster extension</Link> comparison walks
              through both.
            </p>
            <p className="prose-p">
              Quiet <em>video</em> instead of a quiet audio file? The{" "}
              <Link href="/video-volume-booster/">video volume booster</Link> raises an MP4 or WebM&apos;s sound track
              in your browser the same way.
            </p>
            <p className="prose-p">
              The file is already an MP3 and must stay one? The{" "}
              <Link href="/increase-mp3-volume/">increase MP3 volume</Link> page applies the same
              limiter-guarded boost to the MP3 itself and saves it back out as an MP3.
            </p>
          </section>
          {content.faq?.length ? (
            <section className="section" aria-labelledby="faq-title">
              <h2 id="faq-title">Questions about making audio louder</h2>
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

          <section className="section closing" aria-label="Back to the tool">
            <p className="prose-p">
              Ready to hear it? The tool is at the top of this page — pick a file, set the gain and
              download the louder result without leaving it.
            </p>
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
