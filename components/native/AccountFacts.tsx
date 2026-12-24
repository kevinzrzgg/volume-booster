"use client";

// The account page's live facts: the plan answer (/api/pay/plan) beside the
// sign-in state, so a signed-in visitor sees their tier's numbers at a glance
// and a signed-out visitor sees the free plan's numbers instead of a promise.
// Every word is a prop (lib/ui-strings.ts via uiStringsFor); no literals here.

import { useEffect, useState } from "react";

import { useAccount, type Account } from "@/components/AccountArea";
import type { UiStrings } from "@/lib/ui-strings";

type PlanLimits = {
  max_file_mb?: number;
  files_per_task?: number;
  audio_export?: string[];
  video_export?: string[];
};

type PlanAnswer = { plan?: string; limits?: PlanLimits };

type AccountFactsProps = { t: UiStrings };

const PLAN_NAMES: Record<string, string> = {
  free: "Free",
  pro: "Pro monthly",
  "pro-annual": "Pro yearly",
  studio: "Studio monthly",
  "studio-annual": "Studio yearly",
  credits: "Credit pack (30 days)",
};

function fmtSize(mb: number): string {
  return mb >= 1024 ? `${Math.round((mb / 102.4)) / 10} GB` : `${mb} MB`;
}

function fmtExports(limits: PlanLimits): string {
  const parts = [...(limits.audio_export ?? []), ...(limits.video_export ?? [])];
  return parts.length ? parts.map((part) => part.toUpperCase()).join(", ") : "—";
}

export function AccountFacts({ t }: AccountFactsProps) {
  const account: Account = useAccount();
  const [plan, setPlan] = useState<PlanAnswer | null>(null);

  useEffect(() => {
    if (account.status === "loading") return;
    let alive = true;
    fetch("/api/pay/plan", { credentials: "same-origin", headers: { accept: "application/json" }, cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((body) => {
        if (alive && body && typeof body === "object") setPlan(body as PlanAnswer);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [account.status]);

  if (account.status === "loading" || !plan) return null;

  const limits = plan.limits ?? {};
  const tier = plan.plan ?? "free";
  const signedIn = account.status === "signed-in";
  const rows: Array<[string, string]> = [
    [t.accountPlan, PLAN_NAMES[tier] ?? tier],
    [t.accountFilesPerTask, String(limits.files_per_task ?? 1)],
    [t.accountMaxFile, limits.max_file_mb ? fmtSize(limits.max_file_mb) : "100 MB"],
    [t.accountExports, fmtExports(limits)],
  ];

  return (
    <div className="account-facts" data-signed-in={signedIn ? "" : undefined} data-shipsite-plan={tier}>
      <h3>{t.accountFactsTitle}</h3>
      <dl className="fact-list">
        {rows.map(([label, value]) => (
          <div key={label} className="fact-row">
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <p className="fact-note">{signedIn ? t.accountSignedInNote : t.accountSignedOutNote}</p>
      {signedIn ? (
        <p className="fact-action">
          {tier === "free" ? (
            <a className="link-quiet" href="/pricing/">
              {t.accountUpgrade}
            </a>
          ) : (
            <a className="link-quiet" href="/api/pay/portal">
              {t.accountManage}
            </a>
          )}
        </p>
      ) : null}
    </div>
  );
}
