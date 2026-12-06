import Link from "next/link";
import NavLinks from "@/components/site/NavLinks";
import { siteConfig } from "@/lib/site-config";

/** The site's shared header. Logo left, links grouped close together,
 * nothing stretched across the bar. On a phone the nav is one short row. */
export function SiteHeader() {
  return (
    <header className="site-head">
      <div className="shell site-head-in">
        <Link href="/" className="brand" aria-label="Volume Booster home">
          <svg className="brand-mark" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
            <path d="M3 9v6h4l5 4V5L7 9H3z" fill="var(--accent)" />
            <path d="M16 8a5 5 0 0 1 0 8" stroke="var(--accent)" strokeWidth="2" fill="none" strokeLinecap="round" />
            <path d="M19 5.5a9 9 0 0 1 0 13" stroke="var(--accent)" strokeWidth="2" fill="none" strokeLinecap="round" opacity="0.6" />
          </svg>
          <span>{siteConfig.brandName}</span>
        </Link>
        <NavLinks links={siteConfig.nav} />
      </div>
      <div className="ledstrip" aria-hidden="true" />
    </header>
  );
}

/** The site's shared footer: the link groups from config, the contact email
 * on every page, and the smallprint. */
export function SiteFooter() {
  const email = siteConfig.contactEmail;
  return (
    <footer className="site-foot">
      <div className="shell site-foot-in">
        <div className="foot-groups">
          {(siteConfig.footerGroups ?? []).map((group) => (
            <nav key={group.title} className="foot-group" aria-label={group.title}>
              <h2 className="foot-title">{group.title}</h2>
              <ul>
                {group.links.map((link) => (
                  <li key={link.href}>
                    <Link href={link.href}>{link.label}</Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
          <div className="foot-group">
            <h2 className="foot-title">Reach us</h2>
            <ul>
              <li>
                <a href={`mailto:${email}`}>{email}</a>
              </li>
            </ul>
          </div>
        </div>
        <p className="foot-note">{siteConfig.footerNote}</p>
      </div>
    </footer>
  );
}
