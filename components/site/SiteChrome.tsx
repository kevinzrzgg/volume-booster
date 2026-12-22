"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { siteConfig } from "@/lib/site-config";
import type { SiteConfig } from "@/lib/content";

/** The site's shared header. Logo left, links grouped close together,
 * nothing stretched across the bar. On a phone the nav is one short row. */
export function SiteHeader({
  config = siteConfig,
  currentPath,
}: {
  config?: SiteConfig;
  currentPath?: string;
}) {
  const pathname = usePathname();
  const current = currentPath ?? pathname;
  return (
    <header className="site-head">
      <div className="shell site-head-in">
        <Link href="/" className="brand" aria-label="Volume Booster home">
          {config.brandLogo ? (
            <img src={config.brandLogo} alt="" className="brand-logo" />
          ) : (
            <svg className="brand-mark" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
              <path d="M3 9v6h4l5 4V5L7 9H3z" fill="var(--accent)" />
              <path d="M16 8a5 5 0 0 1 0 8" stroke="var(--accent)" strokeWidth="2" fill="none" strokeLinecap="round" />
              <path d="M19 5.5a9 9 0 0 1 0 13" stroke="var(--accent)" strokeWidth="2" fill="none" strokeLinecap="round" opacity="0.6" />
            </svg>
          )}
          <span>{config.brandName}</span>
        </Link>
        <nav className="site-nav" aria-label="Main">
          {(config.nav ?? []).map((link) => (
            <Link
              key={link.href}
              href={link.href}
              aria-current={current === link.href ? "page" : undefined}
            >
              {link.label}
            </Link>
          ))}
        </nav>
        {/* Free-first launch: no sign-in entry point. Free use needs no
            account; sign-in returns with a paid plan. */}
      </div>
      <div className="ledstrip" aria-hidden="true" />
    </header>
  );
}

/** The site's shared footer: the link groups from config, the contact email
 * on every page, and the smallprint. */
export function SiteFooter({ config = siteConfig }: { config?: SiteConfig }) {
  const email = config.contactEmail ?? "hello@volumebooster.shop";
  return (
    <footer className="site-foot">
      <div className="shell site-foot-in">
        <div className="foot-groups">
          {(config.footerGroups ?? []).map((group) => (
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
        <p className="foot-note">{config.footerNote}</p>
      </div>
    </footer>
  );
}
