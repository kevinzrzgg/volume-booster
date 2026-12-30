"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { siteConfig } from "@/lib/site-config";
import { AccountArea } from "@/components/AccountArea";
import { uiStringsFor } from "@/lib/ui-strings";
import type { SiteConfig } from "@/lib/content";

/** The site's shared header. Brand left, nav links grouped together, the
 * account at the far right (never a hand-built sign-in control). On a phone
 * the links fold into one menu drawer that also carries the account actions;
 * the bar itself stays one compact row (owner, 2026-12-07: the header keeps
 * about half its old height so the tool leads the first screen). */
export function SiteHeader({
  config = siteConfig,
  currentPath,
}: {
  config?: SiteConfig;
  currentPath?: string;
}) {
  const t = uiStringsFor(siteConfig.language ?? "en");
  const pathname = usePathname();
  const current = currentPath ?? pathname;
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [menuOpen]);

  // The pricing contract's tier names, for the account menu's plan line.
  const planName = (id: string) =>
    id === "free" ? t.planNameFree
      : id === "pro" ? t.planNamePro
      : id === "pro-annual" ? t.planNameProYearly
      : id === "studio" ? t.planNameStudio
      : id === "studio-annual" ? t.planNameStudioYearly
      : id === "credit-pack" ? t.planNameCreditPack
      : id.charAt(0).toUpperCase() + id.slice(1);

  return (
    <header className="site-head">
      <div className="shell site-lines">
        <div className="site-head-in">
        <Link href="/" className="brand" aria-label={`${config.brandName} home`}>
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
        <div className="head-account">
          <AccountArea planName={planName} />
          <button
            type="button"
            className="head-menu-btn"
            aria-expanded={menuOpen}
            aria-controls="site-menu"
            aria-label={t.menuLabel}
            onClick={() => setMenuOpen((open) => !open)}
          >
            <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
              <path d="M2 4.5h14M2 9h14M2 13.5h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        </div>
      </div>
      {menuOpen ? (
        <div className="site-menu" id="site-menu">
          <nav className="site-menu-nav" aria-label="Menu">
            {(config.nav ?? []).map((link) => (
              <Link
                key={link.href}
                href={link.href}
                aria-current={current === link.href ? "page" : undefined}
                onClick={() => setMenuOpen(false)}
              >
                {link.label}
              </Link>
            ))}
          </nav>
          <AccountArea layout="list" planName={planName} />
        </div>
      ) : null}
      <div className="ledstrip" aria-hidden="true" />
    </header>
  );
}

/** The site's shared footer: the link groups from config, the contact email
 * on every page, and the smallprint. */
export function SiteFooter({ config = siteConfig }: { config?: SiteConfig }) {
  const t = uiStringsFor(siteConfig.language ?? "en");
  const email = config.contactEmail ?? "";
  return (
    <footer className="site-foot">
      <div className="shell site-lines">
        <div className="site-foot-in">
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
            <h2 className="foot-title">{t.reachUs}</h2>
            <ul>
              <li>
                {email ? <a href={`mailto:${email}`}>{email}</a> : null}
              </li>
            </ul>
          </div>
        </div>
        <p className="foot-note">{config.footerNote}</p>
      </div>
      </div>
    </footer>
  );
}
