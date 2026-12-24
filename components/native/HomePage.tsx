import Link from "next/link";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { md } from "@/components/site/md";
import VolumeBoosterTool from "./VolumeBoosterTool";
import { uiStringsFor } from "@/lib/ui-strings";
import type { NativeRouteProps } from "./registry";

/** The home page: the boost console on the first screen, then the sections
 * the copy gives, in their order, and the page ends back at the tool. */
export default function HomePage({ content }: NativeRouteProps) {
  const t = uiStringsFor("en");
  // The copy's own faq section (id "faq") is where content.faq renders; the page
  // ends inside it with the one action back at the tool.
  const faqSection = content.sections.find((section) => section.id === "faq");
  const closing = faqSection ?? content.sections[content.sections.length - 1];
  const body = content.sections.filter((section) => section !== closing);
  const cta = content.ctas?.[0];
  return (
    <>
      <SiteHeader />
      <main id="main" className="shell guide">
        <div className="top">
          <div className="hero">
            <h1>{content.h1}</h1>
          </div>
          <div id="tool" className="tool-anchor" data-tool="volume-booster">
            <VolumeBoosterTool t={t} />
          </div>
          <p className="lede">{md(content.heroText)}</p>
        </div>

        {body.map((section) => (
          <section key={section.id} id={section.id} className="section" aria-labelledby={`${section.id}-title`}>
            <h2 id={`${section.id}-title`}>{section.title}</h2>
            {section.body ? <p className="prose-p">{md(section.body)}</p> : null}
            {section.id === "how-it-works" ? <BoostPathFigure /> : null}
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
            {section.id === "how-it-works" ? <BoostStageTable /> : null}
            {section.id === "privacy" ? <LocalOrCloudTable /> : null}
            {section.id === "formats" ? (
              <>
                <FormatsTable />
                <PeaksFigure />
              </>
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

        {content.faq?.length && faqSection ? (
          <section id={faqSection.id} className="section" aria-labelledby={`${faqSection.id}-title`}>
            <h2 id={`${faqSection.id}-title`}>{faqSection.title}</h2>
            <div className="faq">
              {content.faq.map((entry) => (
                <details key={entry.question}>
                  <summary>{entry.question}</summary>
                  <p>{md(entry.answer)}</p>
                </details>
              ))}
            </div>
            {cta ? (
              <p className="closing-action">
                <Link className="btn-primary" href="#tool">
                  {cta.label}
                </Link>
              </p>
            ) : null}
          </section>
        ) : closing ? (
          <section id={closing.id} className="section closing" aria-labelledby={`${closing.id}-title`}>
            <h2 id={`${closing.id}-title`}>{closing.title}</h2>
            {closing.body ? <p className="prose-p">{md(closing.body)}</p> : null}
            {cta ? (
              <p className="closing-action">
                <Link className="btn-primary" href="#tool">
                  {cta.label}
                </Link>
              </p>
            ) : null}
          </section>
        ) : null}
      </main>
      <SiteFooter />
    </>
  );
}

/** Stage table of the same four local steps, so the how-to stretch has a landing. */
function BoostStageTable() {
  const rows = [
    ["Decode", "Browser reads the file locally"],
    ["Peak", "True peak is measured"],
    ["Gain", "Your preset raises the whole file"],
    ["Limit", "Ceiling holds peaks under 0 dB"],
  ];
  return (
    <table className="boost-table">
      <caption>What each stage of the boost does</caption>
      <thead>
        <tr>
          <th scope="col">Stage</th>
          <th scope="col">What happens</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([stage, what]) => (
          <tr key={stage}>
            <th scope="row">{stage}</th>
            <td>{what}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Where the job happens: this tool vs an upload service, drawn as a table. */
function LocalOrCloudTable() {
  const rows = [
    ["Processing happens on", "Your device, inside the browser", "A remote server"],
    ["Sent during the job", "Nothing — the file never leaves the machine", "The whole file, uploaded first"],
    ["The job starts", "The moment you set the gain", "After the upload and a queue wait"],
  ];
  return (
    <table className="boost-table">
      <caption>Local boosting against an upload service</caption>
      <thead>
        <tr>
          <th scope="col"></th>
          <th scope="col">This tool</th>
          <th scope="col">Upload tools</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([what, local, cloud]) => (
          <tr key={what}>
            <th scope="row">{what}</th>
            <td>{local}</td>
            <td>{cloud}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** What each input saves as, per plan — same facts as the copy above it. */
function FormatsTable() {
  const rows = [
    ["Audio files", "MP3", "MP3"],
    ["Video files", "MP4", "MP4, or the original container (MOV, MKV, AVI, WebM)"],
  ];
  return (
    <table className="boost-table">
      <caption>What your file saves as</caption>
      <thead>
        <tr>
          <th scope="col">You bring</th>
          <th scope="col">Free tool saves</th>
          <th scope="col">Paid plans save</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([input, free, paid]) => (
          <tr key={input}>
            <th scope="row">{input}</th>
            <td>{free}</td>
            <td>{paid}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Four local stages of a boost, drawn in code so the how-to is not a wall of text. */
function BoostPathFigure() {
  const stages = ["Decode", "Peak", "Gain", "Limit"];
  return (
    <figure className="boost-path" aria-label="Four stages of a local boost: decode, peak, gain, limiter">
      <svg viewBox="0 0 520 72" role="img" focusable="false" aria-hidden="true">
        {stages.map((label, i) => {
          const x = i * 132;
          return (
            <g key={label}>
              {i < stages.length - 1 ? (
                <line x1={x + 96} y1="28" x2={x + 128} y2="28" className="bp-arrow" />
              ) : null}
              <rect x={x} y="8" width="96" height="40" rx="8" className="bp-box" />
              <text x={x + 48} y="34" textAnchor="middle" className="bp-label">
                {label}
              </text>
            </g>
          );
        })}
      </svg>
      <figcaption>Decode, measure the peak, apply gain, then hold the ceiling — all in the browser.</figcaption>
    </figure>
  );
}

/** One figure of the section's own subject: a before/after peak diagram drawn
 * in code, the way the limiter works — the boosted peak lands just under the
 * ceiling. Numbers are the tool's documented example, not a live result. */
function PeaksFigure() {
  return (
    <figure className="peaks-figure" aria-label="Diagram of a peak before and after boosting with the limiter engaged">
      <svg viewBox="0 0 560 128" role="img" focusable="false" aria-label="Peak diagram: the boosted waveform touches the 0 dBFS ceiling without clipping over it">
        <text x="0" y="20" className="pf-label">Peak before boost</text>
        <rect x="0" y="28" width="230" height="18" rx="4" className="pf-track" />
        <rect x="0" y="28" width="118" height="18" rx="4" className="pf-bar" />
        <text x="126" y="42" className="pf-num">−14.2 dB</text>
        <text x="0" y="80" className="pf-label">After +9.5 dB, limiter on</text>
        <rect x="0" y="88" width="230" height="18" rx="4" className="pf-track" />
        <rect x="0" y="88" width="214" height="18" rx="4" className="pf-bar pf-hot" />
        <text x="222" y="102" className="pf-num pf-num-accent">−0.6 dB</text>
        <line x1="242" y1="16" x2="242" y2="112" className="pf-safe" />
        <text x="250" y="112" className="pf-safe-label">0 dB ceiling</text>
      </svg>
      <figcaption>
        The limiter holds the boosted peak just under full scale, so loud never turns into distorted.
      </figcaption>
    </figure>
  );
}
