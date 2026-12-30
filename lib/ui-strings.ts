// Every visitor-facing word the site's own code writes, by key. Approved page
// copy lives in content/*.json and renders verbatim; these strings cover the
// chrome, the tool's states and the forms. English only (owner rule).
// The contact email is config.contactEmail, never a literal here.

export type UiStrings = typeof en;

const en = {
  // chrome
  skipToContent: "Skip to the tool",
  menuLabel: "Menu",
  planNameFree: "Free",
  planNamePro: "Pro",
  planNameProYearly: "Pro yearly",
  planNameStudio: "Studio",
  planNameStudioYearly: "Studio yearly",
  planNameCreditPack: "Credit pack",
  billingMonthly: "Monthly",
  billingYearly: "Yearly",
  billingPeriodGroup: "Billing period",
  planChipPopular: "Most popular",
  reachUs: "Reach us at",
  faqTitle: "Frequently asked questions",
  tableNote: "Checked",
  checkoutPaused: "Checkout is paused while payment is under review.",

  // tool — states and controls
  freePlanLabel: "Free plan",
  proPlanLabel: "Pro",
  dropTitle: "Choose an MP3 or WAV file",
  dropHint: "Drag it here or pick one from this device — nothing is uploaded.",
  dropLoaded: "Loaded — set the boost and download, or choose a different file.",
  dropButton: "Choose file",
  dropChange: "Choose a different file",
  notReady: "Choose a file first",
  prepare: "Prepare download",
  working: "Reading your file…",
  boostingLine: "Boosting gain…",
  encodingMp3: "Encoding MP3…",
  encodingWav: "Encoding WAV…",
  limitsLineOne: "1 file per task · files up to {mb} MB",
  limitsLineMany: "{n} files per task · files up to {mb} MB",
  errNotMedia: "Choose an MP3 or WAV file — the tool boosts those two formats.",
  errDecode: "This file could not be decoded in your browser. Try another MP3 or WAV.",
  errTooLarge: "{size} is over this plan's limit — files up to {mb} MB.",
  errExport: "The export failed — your file and boost are still here. Try the download again.",
  limitFiles: "The free plan boosts one file per task — drop one file. Pro boosts 10 per task.",

  // tool — gain fader, presets, meter, readouts
  gainLabel: "Boost level",
  readoutUnit: "% volume",
  preset50: "+50 %",
  preset2: "2×",
  preset3: "3×",
  presetMax: "Max",
  limiterOn: "limiter on",
  meterLabel: "Level — green is clean, amber is near the limit",
  meterSafe: "safe limit",
  meterHot: "near the limit",
  origPeak: "Original peak",
  boostedPeak: "Boosted peak",
  loudness: "Loudness (LUFS)",
  appliedGain: "Gain applied",
  safeCap: "Limiter cap",
  clipnote: "Past the mark, a limiter keeps the boost from clipping.",
  hotWarning: "That boost is past the safe mark — the limiter is holding the ceiling so the result stays clean.",

  // tool — result actions
  resultAudio: "Boosted result, listen here",
  playOriginal: "Play original",
  playBoosted: "Play boosted",
  pause: "Pause",
  downloadMp3: "Download MP3",
  downloadWav: "Download WAV",
  downloadNote: "Rendered here in your browser — nothing is uploaded.",
  moreOptions: "More options",
  qualityLabel: "MP3 quality",
  quality320: "High — 320 kbps",
  quality192: "Standard — 192 kbps",
  quality128: "Compact — 128 kbps",
  trySample: "Try a sample file",
  sampleCredit: "Sample: “Maple Leaf Rag” played by the 1914 recording's pianist, public domain.",
  footLine: "Boosted audio is your own file; the site never uploads it.",
  upNext: "Boosting a whole batch of files at once is part of Volume Booster Pro.",
  seePro: "See Pro from $1",

  // account page
  accountFactsTitle: "Your plan and limits",
  accountPlan: "Plan",
  accountFilesPerTask: "Files per task",
  accountMaxFile: "Largest file",
  accountExports: "Export formats",
  accountManage: "Manage billing",
  accountUpgrade: "Upgrade to Pro",
  accountSignedOutNote: "Sign in to see the plan your account carries.",
  accountSignedInNote: "Your plan and the limits it carries show below.",

  // contact form
  formEmail: "Your email (for the reply)",
  formMessage: "What do you need?",
  formSend: "Send message",
  formSending: "Sending…",
  formSent: "Message stored — we answer by email, usually within two working days.",
  formError: "The message could not be stored. Please try again in a moment.",
  formHint: "Questions about a boost, a plan or a file that would not decode — we answer every message.",

  // sign-in notices
  signinNoticeOkTitle: "You are signed in",
  signinNoticeOkBody: "Signed in as {email}. Your plan and the limits it carries show below.",
  signinNoticeErrTitle: "Sign-in did not finish",
  signinNoticeErrBody: "Google sign-in returned an error and you are not signed in. Nothing changed on your account.",
  signinRetry: "Try again",
  signinDismiss: "Dismiss",
};

export function uiStringsFor(_language: string): UiStrings {
  // The site is English-only; other locales fall back to the primary strings.
  return en;
}
