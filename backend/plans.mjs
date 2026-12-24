// The pricing contract's tiers and limits, in one place. GET /api/pay/plan
// serves exactly these numbers; the checkout and webhook grant them. No
// component keeps its own copy: pages read the plan answer.
//
// The owner set the offer (2026-12-24): four things to buy — Free, Pro,
// Studio and a one-time Credit pack; Pro and Studio each in monthly and
// yearly billing; Pro's first month $2, then back to the regular price.
// No lifetime or one-time plan tier (owner, 2026-12-24, P25).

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
  priority_support: true,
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
  early_access: true,
};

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
    intro: { kind: "first_period_price", price_usd: 2, first_time_only: true },
    limits: PRO_LIMITS,
  },
  "pro-annual": {
    tier_id: "pro-annual",
    price_usd: 39,
    billing_period: "year",
    product: "sub",
    limits: PRO_LIMITS,
  },
  studio: {
    tier_id: "studio",
    price_usd: 9.99,
    billing_period: "month",
    product: "sub",
    limits: STUDIO_LIMITS,
  },
  "studio-annual": {
    tier_id: "studio-annual",
    price_usd: 89,
    billing_period: "year",
    product: "sub",
    limits: STUDIO_LIMITS,
  },
  credits: {
    tier_id: "credits",
    price_usd: 9,
    billing_period: null,
    product: "onetime",
    term_days: 30,
    limits: STUDIO_LIMITS,
  },
};

// The Credit pack's window: one payment buys 30 days of Studio limits, then
// it ends on its own — nothing renews, and the grant expires server-side.
export const CREDITS_TERM_DAYS = 30;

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
    if (tier.intro) out[id].intro = tier.intro;
    if (tier.term_days) out[id].term_days = tier.term_days;
  }
  return out;
}

// A Credit pack order runs from the moment it was granted to term_days later.
function creditsActive(order) {
  const start = Number(order?.granted_at ?? order?.created_at ?? 0);
  if (!start) return false;
  return Date.now() < start + CREDITS_TERM_DAYS * 86400000;
}

// The tier a granted order carries; an annual subscription answers as its
// monthly twin's limits (same numbers, distinct billing). A Credit pack holds
// Studio's limits only inside its 30-day window; an expired pack falls away.
export function effectiveTier(activeOrders) {
  if (!activeOrders || activeOrders.length === 0) return "free";
  const score = { "studio-annual": 5, studio: 4, credits: 3, pro: 2, "pro-annual": 2 };
  let best = null;
  for (const order of activeOrders) {
    if (order.status !== "granted") continue;
    if (order.plan_id === "credits" && !creditsActive(order)) continue;
    if (!best || (score[order.plan_id] ?? 0) > (score[best.plan_id] ?? 0)) best = order;
  }
  return best ? best.plan_id : "free";
}
