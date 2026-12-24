// The pricing contract's tiers and limits, in one place. GET /api/pay/plan
// serves exactly these numbers; the checkout and webhook grant them. No
// component keeps its own copy: pages read the plan answer.
//
// Contract, per the owner's offer decision of 2026-12-24 (offer-decisions.md,
// orq_r1l4md1bde): Free, Pro ($4.99/mo with a $2 first month for new
// customers) and Studio ($9.99/mo) each with monthly and yearly billing, and
// a one-time Credit Pack at $19.95 (100 boosts, never expire). No lifetime
// plan: the owner rejected that pricing kind on the payment platform.

export const PROJECT_ID_VAR = "SHIPSITE_PROJECT_ID";

const PRO_LIMITS = {
  max_file_mb: 2048,
  files_per_task: 10,
  audio_export: ["mp3", "wav"],
  video_export: ["mp4"],
  keep_original_video_container: true,
  export_formats: "MP3, MP4, plus original container for MOV/MKV/AVI/WebM video",
  saved_presets: 20,
  batch: true,
};

const STUDIO_LIMITS = {
  max_file_mb: 5120,
  files_per_task: 25,
  audio_export: ["mp3", "wav"],
  video_export: ["mp4"],
  keep_original_video_container: true,
  export_formats: "MP3, MP4, plus original container for MOV/MKV/AVI/WebM video",
  saved_presets: 100,
  batch: true,
  priority_support: true,
};

export const TIERS = {
  free: {
    tier_id: "free",
    price_usd: 0,
    billing_period: null,
    product: null,
    limits: {
      max_file_mb: 500,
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
    intro: { kind: "first_period_price", price_usd: 2, first_time_only: true },
    limits: { ...PRO_LIMITS },
  },
  "pro-annual": {
    tier_id: "pro-annual",
    price_usd: 39,
    billing_period: "year",
    product: "sub",
    limits: { ...PRO_LIMITS },
  },
  studio: {
    tier_id: "studio",
    price_usd: 9.99,
    billing_period: "month",
    product: "sub",
    limits: { ...STUDIO_LIMITS },
  },
  "studio-annual": {
    tier_id: "studio-annual",
    price_usd: 99,
    billing_period: "year",
    product: "sub",
    limits: { ...STUDIO_LIMITS },
  },
  "credit-pack": {
    tier_id: "credit-pack",
    price_usd: 19.95,
    billing_period: null,
    product: "onetime",
    // 100 boosts, never expire; while credits last the pack works at the
    // Studio per-task ability (25 files/task, 5 GB, original container).
    boost_credits: 100,
    limits: { ...STUDIO_LIMITS, saved_presets: 0, priority_support: false },
  },
};

// The entry offer the whole funnel leads with: Pro's $2 first month.
export const ENTRY_OFFER = {
  id: "pro-first-month-2",
  tierId: "pro",
  button: "Get Pro — $2 first month",
  terms: "Then $4.99/mo. Cancel anytime.",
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
    if (tier.boost_credits) out[id].boost_credits = tier.boost_credits;
    if (tier.intro) out[id].intro = tier.intro;
  }
  return out;
}

// The tier a granted order carries; an annual subscription answers as its
// monthly twin's limits (same numbers, distinct billing). A Credit Pack
// works at the Studio per-task ability while its credits last.
export function effectiveTier(activeOrders) {
  if (!activeOrders || activeOrders.length === 0) return "free";
  const score = { studio: 5, "studio-annual": 5, "credit-pack": 3, pro: 2, "pro-annual": 2 };
  let best = null;
  for (const order of activeOrders) {
    if (order.status !== "granted") continue;
    if (!best || (score[order.plan_id] ?? 0) > (score[best.plan_id] ?? 0)) best = order;
  }
  return best ? best.plan_id : "free";
}
