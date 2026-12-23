// The pricing contract's tiers and limits, in one place. GET /api/pay/plan
// serves exactly these numbers; the checkout and webhook grant them. No
// component keeps its own copy: pages read the plan answer.

export const PROJECT_ID_VAR = "SHIPSITE_PROJECT_ID";

export const TIERS = {
  free: {
    tier_id: "free",
    price_usd: 0,
    billing_period: null,
    product: null,
    limits: {
      max_file_mb: 100,
      files_per_task: 1,
      audio_export: ["mp3", "wav"],
      video_export: ["mp4"],
      keep_original_video_container: false,
      export_formats: "MP3 (audio), MP4 (video, non-MP4 input converts to MP4)",
      saved_presets: 0,
      batch: false,
    },
  },
  pro: {
    tier_id: "pro",
    price_usd: 4.99,
    billing_period: "month",
    product: "sub",
    intro: { kind: "first_period_price", price_usd: 1, first_time_only: true },
    limits: {
      max_file_mb: 2048,
      files_per_task: 10,
      audio_export: ["mp3", "wav"],
      video_export: ["mp4"],
      keep_original_video_container: true,
      export_formats: "MP3, MP4, plus original container for MOV/MKV/AVI/WebM video",
      saved_presets: 20,
      batch: true,
      priority_support: true,
    },
  },
  "pro-annual": {
    tier_id: "pro-annual",
    price_usd: 39,
    billing_period: "year",
    product: "sub",
    limits: {
      max_file_mb: 2048,
      files_per_task: 10,
      audio_export: ["mp3", "wav"],
      video_export: ["mp4"],
      keep_original_video_container: true,
      export_formats: "MP3, MP4, plus original container for MOV/MKV/AVI/WebM video",
      saved_presets: 20,
      batch: true,
      priority_support: true,
    },
  },
  lifetime: {
    tier_id: "lifetime",
    price_usd: 49,
    billing_period: null,
    product: "onetime",
    limits: {
      max_file_mb: 5120,
      files_per_task: 25,
      audio_export: ["mp3", "wav"],
      video_export: ["mp4"],
      keep_original_video_container: true,
      export_formats: "MP3, MP4, plus original container for MOV/MKV/AVI/WebM video",
      saved_presets: 100,
      batch: true,
      priority_support: true,
      early_access: true,
    },
  },
};

// The entry offer the whole funnel leads with: Pro's $1 first month.
export const ENTRY_OFFER = {
  id: "pro-first-month-1",
  tierId: "pro",
  button: "Get Pro — $1 first month",
  terms: "Then $4.99/mo. Cancel anytime.",
};

// What each paid tier's page promises, with the number that proves it — the
// plan answer serves these so every claim is checkable against the limits.
export const ENTITLEMENTS = {
  pro: [
    "Original-format video export: MOV, MKV, AVI and WebM kept as-is (keep_original_video_container: true — 4 container formats)",
    "Save up to 20 gain presets to your account (saved_presets: 20)",
    "Priority email support: paid tickets answered ahead of the free queue (priority_support: true)",
    "Batch up to 10 files per task (files_per_task: 10), files up to 2048 MB (max_file_mb: 2048)",
  ],
  "pro-annual": [
    "Everything in Pro monthly, billed once a year at $39 (price_usd: 39, billing_period: year)",
    "Original-format video export: MOV, MKV, AVI and WebM kept as-is (keep_original_video_container: true)",
    "Save up to 20 gain presets (saved_presets: 20); priority email support (priority_support: true)",
  ],
  lifetime: [
    "Everything in Pro: 1 payment of $49 (price_usd: 49, billing_period: null) — no subscription, 0 renewals",
    "All future updates included (early_access: true, never expires)",
    "Files up to 5120 MB (max_file_mb: 5120), 25 files per task (files_per_task: 25), 100 saved presets (saved_presets: 100)",
  ],
};

export function tierLimits(tierId) {
  const tier = TIERS[tierId];
  return tier ? tier.limits : TIERS.free.limits;
}

export function plansMap() {
  const out = {};
  for (const [id, tier] of Object.entries(TIERS)) {
    out[id] = { limits: tier.limits };
    if (tier.price_usd) {
      out[id].price_usd = tier.price_usd;
      out[id].billing_period = tier.billing_period;
    }
    if (tier.intro) out[id].intro = tier.intro;
    if (ENTITLEMENTS[id]) out[id].entitlements = ENTITLEMENTS[id];
  }
  return out;
}

// The tier a granted order carries; an annual subscription answers as its
// monthly twin's limits (same numbers, distinct billing).
export function effectiveTier(activeOrders) {
  if (!activeOrders || activeOrders.length === 0) return "free";
  const score = { lifetime: 3, pro: 2, "pro-annual": 2 };
  let best = null;
  for (const order of activeOrders) {
    if (order.status !== "granted") continue;
    if (!best || (score[order.plan_id] ?? 0) > (score[best.plan_id] ?? 0)) best = order;
  }
  return best ? best.plan_id : "free";
}
