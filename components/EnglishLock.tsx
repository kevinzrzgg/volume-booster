"use client";

import { useLayoutEffect } from "react";

const OPENING = "Opening checkout…";
const UNAVAILABLE = "Purchases are temporarily unavailable. You can stay here and try again later.";
const CJK = /[\u4e00-\u9fff]/;

/**
 * This site is English only. Two platform scripts still key visitor text off
 * document language or the browser language (the checkout notice, the file
 * check). Force English on the document, and replace any Chinese that lands
 * in the checkout notice — never wipe other text, which would blank a page.
 */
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
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["lang"],
    });
    return () => observer.disconnect();
  }, []);
  return null;
}
