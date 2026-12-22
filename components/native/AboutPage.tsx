import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { md } from "@/components/site/md";
import Link from "next/link";
import { siteConfig } from "@/lib/site-config";
import type { NativeRouteProps } from "./registry";

/** About: what the site is for, how a result is made, what it does not do,
 * and who runs it — the trust page's order. The workbench photo sits with
 * who-runs-it, and the way to reach the owner sits at that same moment. */
export default function AboutPage({ content }: NativeRouteProps) {
  return (
    <>
      <SiteHeader />
      <main id="main" className="shell">
        <article>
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
              {section.id === "who-runs-it" ? (
                <>
                  <figure className="framed-photo about-photo">
                    <img
                      src="/images/about-studio.png"
                      alt="The quiet desk the tool is built at: a laptop on a dark workbench beside a small studio monitor and headphones."
                      width={1880}
                      height={1253}
                      loading="lazy"
                    />
                    <figcaption className="photo-credit">
                      The desk this site is built at: one laptop, one small monitor, one pair of headphones. The tool is
                      written and maintained here, between music work.
                    </figcaption>
                  </figure>
                  <p className="prose-p">
                    Questions about a result, a missing feature or your data?{" "}
                    <Link href="/contact/">Write to the owner</Link> — the form on the contact page reaches this desk, and{" "}
                    <a href={`mailto:${siteConfig.contactEmail}`}>{siteConfig.contactEmail}</a> reaches the same inbox.
                  </p>
                </>
              ) : null}
            </section>
          ))}
        </article>
      </main>
      <SiteFooter />
    </>
  );
}
