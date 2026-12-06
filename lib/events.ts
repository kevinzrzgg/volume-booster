// Client-side event reporting to the site's own Worker. Anonymous and
// cookieless: the only grouping key is an in-memory attempt id generated per
// page load — nothing is stored on the visitor's device, and a failure to
// deliver an event must never disturb the tool, so every send is fire-and-
// forget with keepalive (so a pagehide send still leaves).
export function newAttemptId(): string {
  const hex = () =>
    typeof crypto !== "undefined" && crypto.getRandomValues
      ? Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, "0")).join("")
      : Math.floor(Math.random() * 2 ** 53).toString(16).padStart(16, "0").slice(0, 16);
  return hex();
}

export function track(name: string, props: Record<string, unknown> = {}, viaBeacon = false): void {
  if (typeof window === "undefined") return;
  const body = JSON.stringify({ name, props, path: window.location.pathname });
  try {
    if (viaBeacon && typeof navigator !== "undefined" && navigator.sendBeacon) {
      navigator.sendBeacon("/api/_site/events", new Blob([body], { type: "application/json" }));
      return;
    }
    void fetch("/api/_site/events", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
      keepalive: true,
    }).catch(() => {});
  } catch {
    /* measurement must never break the tool */
  }
}
