"use client";

import { useEffect } from "react";
import { track } from "@/lib/events";

// Reports one page_view per full page load. entrance is true when it is the
// first page view of the tab (a fresh visit), tracked with a sessionStorage
// flag — no cookies, nothing beyond the device's own tab storage.
export function PageViewTracker(): null {
  useEffect(() => {
    let entrance = true;
    try {
      entrance = !window.sessionStorage.getItem("vb_page_view");
      window.sessionStorage.setItem("vb_page_view", "1");
    } catch {
      /* storage blocked: report the view anyway */
    }
    track("page_view", { entrance });
  }, []);
  return null;
}
