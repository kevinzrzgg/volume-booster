"use client";

// Renders nothing; on the production build only it appends the owner's
// analytics tags from lib/site-config.json (analyticsTags) to the document
// head. ShipSite keeps analyticsTags current from the owner's settings, so the
// ids here always come from the config — never hard-coded, never from an
// environment variable read at build time. The vendors' bootstrap snippets are
// written as ordinary code (no script-text eval) per the site's CSP contract.
import { useEffect } from "react";
import { siteConfig, isPreviewDeployment } from "@/lib/site-config";

type AnalyticsTags = {
  ga4?: string;
  clarity?: string;
  gtm?: string;
  cloudflare?: string;
  plausible?: { src?: string; domain?: string };
};

export function AnalyticsTags() {
  useEffect(() => {
    if (isPreviewDeployment()) return;
    const tags: AnalyticsTags =
      (siteConfig as { analyticsTags?: AnalyticsTags }).analyticsTags ?? {};
    const head = document.head;
    const addScript = (src: string, attrs: Record<string, string> = {}) => {
      // Never the same tag twice: if a previous run (or another load of this
      // component) already appended this exact src, keep the working tag as
      // it is instead of adding a duplicate.
      for (const existing of Array.from(head.querySelectorAll("script[src]"))) {
        if (existing.getAttribute("src") === src) return;
      }
      const script = document.createElement("script");
      script.src = src;
      script.async = true;
      for (const [name, value] of Object.entries(attrs)) {
        script.setAttribute(name, value);
      }
      head.appendChild(script);
    };

    // Google Analytics 4: gtag.js bootstrap, then the loader. The function
    // must push the Arguments object itself — gtag.js reads arguments[0] as
    // the command and ignores an array a rest parameter would push.
    if (tags.ga4) {
      const w = window as unknown as {
        dataLayer?: unknown[];
        gtag?: (...args: unknown[]) => void;
      };
      w.dataLayer = w.dataLayer || [];
      w.gtag = function gtag() {
        // eslint-disable-next-line prefer-rest-params
        w.dataLayer!.push(arguments);
      };
      w.gtag("js", new Date());
      w.gtag("config", tags.ga4);
      addScript(`https://www.googletagmanager.com/gtag/js?id=${tags.ga4}`);
    }

    // Microsoft Clarity.
    if (tags.clarity) {
      const w = window as unknown as {
        clarity?: ((...args: unknown[]) => void) & { q?: unknown[] };
      };
      w.clarity =
        w.clarity ||
        function clarity() {
          // eslint-disable-next-line prefer-rest-params
          (w.clarity!.q = w.clarity!.q || []).push(arguments);
        };
      addScript(`https://www.clarity.ms/tag/${tags.clarity}`);
    }

    // Google Tag Manager: dataLayer gtm.start, then the container loader.
    if (tags.gtm) {
      const w = window as unknown as { dataLayer?: Record<string, unknown>[] };
      w.dataLayer = w.dataLayer || [];
      w.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
      addScript(`https://www.googletagmanager.com/gtm.js?id=${tags.gtm}`);
    }

    // Cloudflare Web Analytics beacon.
    if (tags.cloudflare) {
      addScript("https://static.cloudflareinsights.com/beacon.min.js", {
        "data-cf-beacon": JSON.stringify({ token: tags.cloudflare }),
      });
    }

    // Plausible (self-hosted src comes from the config). Only an https src
    // loads; anything malformed or non-https is skipped, not guessed at.
    if (tags.plausible?.src) {
      try {
        const plausibleUrl = new URL(tags.plausible.src);
        if (plausibleUrl.protocol !== "https:") {
          throw new Error("plausible src must be https");
        }
        const attrs: Record<string, string> = {};
        if (tags.plausible.domain) attrs["data-domain"] = tags.plausible.domain;
        addScript(tags.plausible.src, attrs);
      } catch {
        // Invalid or non-https src: skip the tag entirely.
      }
    }
  }, []);

  return null;
}
