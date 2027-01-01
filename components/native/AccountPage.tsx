import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { md } from "@/components/site/md";
import { AccountArea } from "@/components/AccountArea";
import { AccountFacts } from "./AccountFacts";
import { SignInNotice } from "./SignInNotice";
import { uiStringsFor } from "@/lib/ui-strings";
import type { NativeRouteProps } from "./registry";

/** Your Account: what signing in is for, stated plainly, with the account
 * itself — the sign-in state and the plan the session carries — as live data
 * at the top, and the signed-in facts under it. */
const PLAN_NAMES: Record<string, string> = {
  free: "Free",
  pro: "Pro monthly",
  "pro-annual": "Pro yearly",
  studio: "Studio monthly",
  "studio-annual": "Studio yearly",
  "credit-pack": "Credit Pack",
};

export default function AccountPage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language ?? "en");
  return (
    <>
      <SiteHeader />
      <main id="main" className="shell read">
        <div className="hero">
          <h1>{content.h1}</h1>
          <p className="lede">{md(content.heroText)}</p>
          <SignInNotice t={t} />
        </div>

        <section className="section account-section" id="account-state" aria-labelledby="account-state-title">
          <h2 id="account-state-title">Plan and limits</h2>
          <div className="account-grid">
            <div className="account-side">
              <AccountArea layout="list" className="account-area" planName={PLAN_NAMES} />
              <p className="plan-note">
                Cancel any time: <strong>Manage subscription</strong> in your account ends the plan, which then runs to the end of the period already paid for.
              </p>
            </div>
            <AccountFacts t={t} />
          </div>
        </section>

        {content.sections.map((section) => (
          <section key={section.id} id={section.id} className="section" aria-labelledby={`${section.id}-title`}>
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

        <section className="section closing" aria-label="Back to the tool">
          <p className="closing-action">
            <a className="btn-primary" href="/">
              Boost a file now
            </a>
          </p>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
