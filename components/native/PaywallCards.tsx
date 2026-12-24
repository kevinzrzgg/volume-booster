"use client";

// The paywall cards both tools share, wired to the pricing contract's entry
// offer (Pro's $2 first month) and to the plan answer the Worker serves.
// Limits and prices come from GET /api/pay/plan; the free limits are the
// fallback while the Worker is unreachable (the tool stays free-first).

import { useEffect, useState } from "react";
import { LimitCard, OfferCard, type PaywallOffer } from "@/components/Paywall";
import type { UiStrings } from "@/lib/ui-strings";

export type ClientLimits = {
  max_file_mb: number;
  files_per_task: number;
  keep_original_video_container: boolean;
};

export const FREE_LIMITS: ClientLimits = {
  max_file_mb: 100,
  files_per_task: 1,
  keep_original_video_container: false,
};

export type PlanInfo = { limits: ClientLimits; paid: boolean; proMaxFileMb: number };

export function usePlanLimits(): PlanInfo {
  const [info, setInfo] = useState<PlanInfo>({ limits: FREE_LIMITS, paid: false, proMaxFileMb: 2048 });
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
            files_per_task: Number(l.files_per_task) > 0 ? Number(l.files_per_task) : 1,
            keep_original_video_container: l.keep_original_video_container === true,
          },
          paid: d.paid === true,
          proMaxFileMb: proMb > 0 ? proMb : 2048,
        });
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  return info;
}

/** The contract's entry offer: Pro's $2 first month, straight to its checkout. */
export function entryOffer(t: UiStrings): PaywallOffer {
  return {
    id: "pro-first-month-1",
    tierId: "pro",
    button: t.offerButton,
    terms: t.offerTerms,
    href: "/api/pay/checkout?plan=pro&offer=pro-first-month-1",
  };
}

/** A file over the free plan's size limit, at the control that met it. */
export function SizeLimitCard({ t, paid, proMaxFileMb }: { t: UiStrings; paid: boolean; proMaxFileMb: number }) {
  if (paid) return null; // the visitor's own plan allows the bigger size — no offer
  return (
    <LimitCard
      offer={entryOffer(t)}
      title={t.limitSizeTitle}
      limit={{ free: FREE_LIMITS.max_file_mb, paid: proMaxFileMb, unit: "megabyte" }}
      freeLabel={t.freePlanLabel}
      paidLabel={t.proPlanLabel}
      workaround={t.limitSizeWorkaround}
    />
  );
}

/** The strong card after a result: what the entry plan adds, from the contract. */
export function ResultOfferCard({ t, paid }: { t: UiStrings; paid: boolean }) {
  if (paid) return null;
  return (
    <OfferCard
      offer={entryOffer(t)}
      moment="result"
      title={t.offerTitle}
      bullets={[t.offerBulletSize, t.offerBulletContainer, t.offerBulletBatch]}
    />
  );
}
