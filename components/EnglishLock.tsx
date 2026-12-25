"use client";

import { useLayoutEffect } from "react";

const OPENING = "Opening checkout…";
const UNAVAILABLE = "Purchases are temporarily unavailable. You can stay here and try again later.";
const CJK = /[\u4e00-\u9fff]/;

/** English only. The selling funnel keys its checkout notice off document
 *  language or the browser language; this site never follows either. */
export function EnglishLock() {
  useLayoutEffect(() => {
    const english = () => {
      if (document.documentElement.lang !== "en") document.documentElement.lang = "en";
      document.querySelectorAll("[data-shipsite-checkout-notice]").forEach((node) => {
        const text = node.textContent || "";
        if (!CJK.test(text)) return;
        node.textContent = text.length > 40 ? UNAVAILABLE : OPENING;
      });
    };
    english();
    const observer = new MutationObserver(english);
    observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, []);
  return null;
}
