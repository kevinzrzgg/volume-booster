// The pricing contract's tiers and limits, in one place. GET /api/pay/plan
// serves exactly these numbers; the checkout and webhook grant them. No
// component keeps its own copy: pages read the plan answer.
//
// Contract monetization/1.3 (2026-12-29): Free (1 file per task, files up to
// 200 MB, MP3 or WAV out, browser processing), Pro monthly at $6 a month
// with a $1 first month for new customers, and Pro annual at $60 a year
// ($5 a month equivalent, a 17% saving against monthly billing). No Studio
// and no Credit Pack are sold any more; the legacy tiers below stay only so
// a buyer who subscribed before the reprice keeps what they bought.

export const PROJECT_ID_VAR = "SHIPSITE_PROJECT_ID";

// The pricing contract's checkout hold (checkout_hold: payment_review): all
// checkout entries stay closed until payment_readiness is live again. While
// this is false nothing can start a checkout — the pricing page shows the
// plans with a paused-checkout note, the tool shows no upgrade cards, and
// /api/pay/checkout answers with the closed state. Flip together with the
// Waffo price alignment when the platform restores selling.
export const SALES_OPEN = false;

const PRO_LIMITS = {
  max_file_mb: 5000,
  files_per_task: 10,
  audio_export: ["mp3", "wav"],
  export_formats: "MP3 or WAV",
  saved_presets: 20,
  batch: true,
};

const FREE_LIMITS = {
  max_file_mb: 200,
  files_per_task: 1,
  audio_export: ["mp3", "wav"],
  export_formats: "MP3 or WAV",
  saved_presets: 0,
  batch: false,
};

// Legacy only: granted before the 2026-12-29 reprice. Kept so webhook grants
// and account lookups for these plans still resolve; never offered for sale.
const LEGACY_STUDIO_LIMITS = {
  max_file_mb: 5120,
  files_per_task: 25,
  audio_export: ["mp3", "wav"],
  export_formats: "MP3 or WAV",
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
    limits: { ...FREE_LIMITS },
  },
  pro: {
    tier_id: "pro",
    price_usd: 6,
    billing_period: "month",
    product: "sub",
    intro: { kind: "first_period_price", price_usd: 1, first_time_only: true },
    limits: { ...PRO_LIMITS },
  },
  "pro-annual": {
    tier_id: "pro-annual",
    price_usd: 60,
    billing_period: "year",
    product: "sub",
    limits: { ...PRO_LIMITS },
  },
  studio: {
    tier_id: "studio",
    price_usd: 9.99,
    billing_period: "month",
    product: "sub",
    limits: { ...LEGACY_STUDIO_LIMITS },
  },
  "studio-annual": {
    tier_id: "studio-annual",
    price_usd: 99,
    billing_period: "year",
    product: "sub",
    limits: { ...LEGACY_STUDIO_LIMITS },
  },
  "credit-pack": {
    tier_id: "credit-pack",
    price_usd: 19.95,
    billing_period: null,
    product: "onetime",
    // 100 boosts, never expire; while credits last the pack works at the
    // Studio per-task ability (25 files/task, 5 GB).
    boost_credits: 100,
    limits: { ...LEGACY_STUDIO_LIMITS, saved_presets: 0, priority_support: false },
  },
};

// The tiers the pricing contract sells, in its own order.
const SELLABLE_TIERS = ["free", "pro", "pro-annual"];

// The entry offer the whole funnel leads with: Pro's $1 first month.
export const ENTRY_OFFER = {
  id: "pro-first-month-1",
  tierId: "pro",
  button: "Get Pro — $1 first month",
  terms: "Then $6/mo. Cancel anytime.",
};

export function tierLimits(tierId) {
  const tier = TIERS[tierId];
  return tier ? tier.limits : TIERS.free.limits;
}

export function plansMap() {
  const out = {};
  for (const id of SELLABLE_TIERS) {
    const tier = TIERS[id];
    out[id] = { limits: tier.limits };
    if (tier.price_usd) {
      out[id].price_usd = tier.price_usd;
      out[id].billing_period = tier.billing_period;
    }
    if (tier.intro) out[id].intro = tier.intro;
  }
  return out;
}

// The tier a granted order carries; an annual subscription answers as its
// monthly twin's limits (same numbers, distinct billing). A legacy Credit
// Pack keeps working at the Studio per-task ability while its credits last.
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
