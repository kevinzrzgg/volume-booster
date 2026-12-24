"use client";

import { useEffect, useState } from "react";

/** The result of the Google sign-in redirect, shown once, in words.
 * The callback lands here with ?signedin=1 or ?signin=error&reason=…
 * — without this card both outcomes look like the same untouched page,
 * which is exactly what a visitor cannot tell apart. Reads the session
 * via props-free window state; all copy arrives through `t`. */
export function SignInNotice({ t }: { t: Record<string, string> }) {
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; email?: string } | null>(
    () => typeof window === "undefined" ? null : readNotice()
  );

  useEffect(() => {
    if (!notice) return;
    if (notice.kind === "ok") {
      fetch("/api/auth/me", { headers: { accept: "application/json" } })
        .then((r) => r.json())
        .then((d) => {
          if (!d || d.signedIn === false) {
            setNotice({ kind: "error" });
            return;
          }
          setNotice({ kind: "ok", email: typeof d.email === "string" ? d.email : undefined });
        })
        .catch(() => { /* keep the quiet success card */ });
    }
    if (typeof window !== "undefined" && window.history.replaceState) {
      const url = new URL(window.location.href);
      url.searchParams.delete("signedin");
      url.searchParams.delete("signin");
      url.searchParams.delete("reason");
      window.history.replaceState({}, "", url.pathname + url.search);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!notice) return null;
  return (
    <p className={notice.kind === "ok" ? "signin-notice signin-notice-ok" : "signin-notice signin-notice-error"} role="status">
      <strong>{notice.kind === "ok" ? t.signinNoticeOkTitle : t.signinNoticeErrTitle}</strong>
      {" "}
      {notice.kind === "ok"
        ? notice.email
          ? `${t.signinNoticeOkBody.replace("Your Google account is active", `Signed in as ${notice.email}`)}`
          : t.signinNoticeOkBody
        : t.signinNoticeErrBody}
      {notice.kind === "error" ? (
        <>
          {" "}
          <a href="/api/auth/google/start?returnTo=%2Faccount%2F%3Fsignedin%3D1">{t.signinNoticeRetry}</a>
        </>
      ) : null}
    </p>
  );
}

function readNotice(): { kind: "ok" | "error" } | null {
  const q = new URLSearchParams(window.location.search);
  if (q.get("signedin") === "1") return { kind: "ok" };
  if (q.get("signin") === "error") return { kind: "error" };
  return null;
}
