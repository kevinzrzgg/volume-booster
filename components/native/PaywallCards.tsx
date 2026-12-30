"use client";

// The plan answer the Worker serves, for the client: limits come from
// GET /api/pay/plan; the fallback below is the pricing contract's free tier
// (1 file per task, files up to 200 MB) while the Worker is unreachable.
//
// Sales are held by the pricing contract's checkout hold
// (checkout_hold: payment_review, see backend/plans.mjs SALES_OPEN), so no
// paywall card is rendered anywhere: the tool shows plain limit messages and
// the pricing page shows the plans with a paused-checkout note. When selling
// reopens, bring back the LimitCard/OfferCard here against the contract's
// entry offer (Pro's $1 first month, offer id pro-first-month-1).

import { useEffect, useState } from "react";

export type ClientLimits = {
  max_file_mb: number;
  files_per_task: number;
};

export const FREE_LIMITS: ClientLimits = {
  max_file_mb: 200,
  files_per_task: 1,
};

export type PlanInfo = { limits: ClientLimits; paid: boolean; proMaxFileMb: number };

export function usePlanLimits(): PlanInfo {
  const [info, setInfo] = useState<PlanInfo>({ limits: FREE_LIMITS, paid: false, proMaxFileMb: 5000 });
  useEffect(() => {
    let alive = true;
    fetch("/api/pay/plan")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!alive || !d) return;
        const l = d.limits ?? {};
        const proMb = Number(d.plans?.pro?.limits?.max_file_mb);
        setInfo({
          limits: {
            max_file_mb: Number(l.max_file_mb) > 0 ? Number(l.max_file_mb) : FREE_LIMITS.max_file_mb,
            files_per_task: Number(l.files_per_task) > 0 ? Number(l.files_per_task) : FREE_LIMITS.files_per_task,
          },
          paid: d.paid === true,
          proMaxFileMb: proMb > 0 ? proMb : 5000,
        });
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  return info;
}
