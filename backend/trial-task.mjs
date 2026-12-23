// Server-only trial_task settlement (measurement policy for prj_a4a5b4b5-2f2).
//
// One row per logical job goes into the existing shipsite_events table at that
// job's final settlement, with the id
//   "evs_" + first 16 lowercase hex chars of SHA-256 of the UTF-8 JSON array
//   ["trial_task", projectId, stableJobId]
// written INSERT OR IGNORE, so a retried settlement of the same logical job is
// idempotent and a duplicate can never double-count.
//
// The fields the policy asks for, and where they come from:
//   access       "free" | "paid" — from the entitlement actually reserved for
//                the job, packs included. Never inferred from the plan tier,
//                the page copy or the price.
//   outcome      "ok" only when the job delivered a usable result to the
//                visitor; "error" otherwise.
//   cost_micros  the actual total USD millionths the job cost, retries
//                included. Null when the job ran at no measurable server cost.
//   allowance    the free tier's limit per 30 days, when the tier has one.
//   hit          1 once per account reaching that allowance, else 0.
//   covered_from ISO timestamp only when measurement has been continuous and
//                complete under this policy since that moment; null before.
// Every unknown is null. Nothing is inferred from lane, page claims, price or
// the visitor's current plan.
//
// SERVER-ONLY: this module runs inside the Worker. The public events route
// refuses the name "trial_task" from browsers (RESERVED_EVENT_NAMES in
// worker.mjs) — a browser POST can never vouch for a settlement, so only code
// holding server evidence (an entitlement reservation, a delivery, a provider
// webhook) may call recordTrialTaskSettlement.
//
// This site's tools (VolumeBoosterTool, LoudnessNormalizerTool) run entirely
// on the visitor's device — nothing is uploaded, by owner decision — so the
// server performs no job, reserves no entitlement and incurs no cost: there is
// no trustworthy settlement point for device work, and those runs are NOT
// settled here (their existing task_complete reporting has no server
// evidence). When a server-side job or a credit pack reservation is ever
// added, call recordTrialTaskSettlement from that server path.

export const TRIAL_PROJECT_ID = "prj_a4a5b4b5-2f2";
export const TRIAL_TASK_EVENT = "trial_task";

/** "evs_" + first 16 lowercase hex chars of SHA-256(JSON array) — the
 * deterministic, collision-safe id the policy pins to one logical job. */
export async function trialTaskRowId(projectId, stableJobId) {
  const payload = JSON.stringify([TRIAL_TASK_EVENT, projectId, stableJobId]);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(payload));
  const hex = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return `evs_${hex.slice(0, 16)}`;
}

/**
 * Settle one logical job. Repeated calls for the same (projectId, stableJobId)
 * are INSERT OR IGNORE: the first settled row wins, retries are no-ops.
 * Only fields with a trustworthy value are passed; unknowns stay null.
 * Returns "inserted" when this call wrote the row, "ignored" when it already
 * existed, and "skipped" when there was nothing trustworthy to settle.
 */
export async function recordTrialTaskSettlement(env, settlement) {
  const projectId = settlement?.projectId ?? TRIAL_PROJECT_ID;
  const stableJobId = settlement?.stableJobId;
  if (typeof stableJobId !== "string" || !stableJobId || stableJobId.length > 200) return "skipped";
  if (!env?.DB) return "skipped";

  // Unknowns null: each field is written only when the caller holds server
  // evidence for it, never a guess. Enum fields accept only their real values;
  // anything else (a caller passing a guess) is stored as null.
  const nonNegative = (value) =>
    typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
  const props = {
    access: settlement.access === "free" || settlement.access === "paid" ? settlement.access : null,
    outcome: settlement.outcome === "ok" || settlement.outcome === "error" ? settlement.outcome : null,
    cost_micros: nonNegative(settlement.costMicros),
    allowance: nonNegative(settlement.allowance),
    hit: settlement.hit === 0 || settlement.hit === 1 ? settlement.hit : null,
    covered_from:
      typeof settlement.coveredFrom === "string" && /^\d{4}-\d{2}-\d{2}T/.test(settlement.coveredFrom)
        ? settlement.coveredFrom
        : null,
  };
  const id = await trialTaskRowId(projectId, stableJobId);
  try {
    const result = await env.DB.prepare("INSERT OR IGNORE INTO shipsite_events (id, name, props) VALUES (?, ?, ?)")
      .bind(id, TRIAL_TASK_EVENT, JSON.stringify(props))
      .run();
    // D1 reports how many rows the statement wrote: 0 means the id already
    // existed, so a retried settlement of the same logical job is a no-op.
    return result?.meta?.changes === 0 ? "ignored" : "inserted";
  } catch (err) {
    // The events table exists in every migrated environment; a D1 without it
    // (a smoke environment that never ran the migrations) is a real failure —
    // settlement is measurement, so it must fail loudly, not silently drop.
    console.error(`trial_task settlement failed: ${err?.message ?? err}`);
    return "skipped";
  }
}
