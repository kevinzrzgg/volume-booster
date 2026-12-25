// The words the site's own code writes, in every language the site serves.
//
// Page copy lives in content/*.json. Everything else a visitor reads comes
// from here: a tool's labels, buttons, placeholders, progress and result
// states, error messages and their fixes, aria-labels, the header's and the
// footer's own words. A component never writes a sentence inline.
//
// How a page uses it: the page (a server component) knows its language
// (the resolved locale's code, or siteConfig.language) and passes
// `uiStringsFor(language)` to its "use client" tool as a prop; the tool
// renders `t.someKey`. This module imports nothing, so a client component
// that does import it ships only these strings, never lib/site-config.json.

/** Every string the site's code uses, in the primary language. */
const primary = {
  // chrome
  skipToContent: "Skip to content",
  navAbout: "About",
  navContact: "Contact",
  menuLabel: "Menu",
  planNameFree: "Free",
  planNamePro: "Pro",
  planNameProYearly: "Pro (yearly)",
  planNameStudio: "Studio",
  planNameStudioYearly: "Studio (yearly)",
  planNameCreditPack: "Credit Pack",
  billingMonthly: "Monthly",
  billingYearly: "Yearly",
  billingPeriodGroup: "Billing period",
  planChipPopular: "Most popular",
  planChipOnePayment: "One payment",
  reachUs: "Reach us",
  footerUpdated: "Last updated 6 December 2026.",

  // shared tool words
  dropTitle: "Choose an audio or video file",
  dropHint: "MP3, WAV, M4A, FLAC, MP4 or WebM",
  videoDropTitle: "Choose a video file",
  videoDropHint: "MP4, MOV, MKV, AVI or WebM",
  videoNote: "The video keeps its picture — the sound track gets the boost.",
  dropButton: "Choose file",
  dropChange: "Choose a different file",
  notReady: "Choose a file first",
  prepare: "Prepare download",
  working: "Reading your file…",
  freePlanLabel: "Free plan",
  proPlanLabel: "Pro",
  errNotMedia: "That file type is not supported. Choose MP3, WAV, M4A, FLAC, MP4 or WebM.",
  errDecode: "This file could not be decoded in your browser. Try MP3, WAV, M4A, MP4 or WebM.",
  errTooLarge: "This file is over the limit your plan allows.",
  errEngine: "The video engine could not be loaded. Check your connection and try again — your file is still here.",
  moreOptions: "More options",
  footLine: "Processed on your device — nothing is uploaded.",

  // boost tool
  encodingMp3: "Encoding MP3…",
  encodingWav: "Encoding WAV…",
  encodingMp4: "Rendering MP4…",
  encodingKeep: "Rendering in the original format…",
  engineLine: "Loading the video engine — about {mb} MB, once per visit…",
  engineStart: "Starting the video engine…",
  downloadMp3: "Download MP3",
  downloadWav: "Download WAV",
  downloadMp4: "Download MP4",
  downloadNote: "Rendered here in your browser — nothing is uploaded.",
  keepOriginal: "Keep the original format (MOV, MKV, AVI, WebM)",
  containerBenefit: "Free exports MP4 — Pro keeps MOV, MKV, AVI and WebM as they are.",
  playOriginal: "Play original",
  playBoosted: "Play boosted",
  pause: "Pause",
  gainLabel: "Boost",
  resultAudio: "Boosted result, listen here",
  limiterOn: "limiter on",
  hotOption: "may distort",
  meterLabel: "Level — green is clean, amber is near the limit",
  meterSafe: "Level meter at a safe level",
  meterHot: "Level meter running into the amber range",
  safeCap: "Safe limit for this file",
  origPeak: "Original peak",
  boostedPeak: "Boosted peak",
  loudness: "Loudness",
  appliedGain: "Applied gain",
  hotWarning: "Above 300% the limiter works hard to stop clipping — very high boosts can distort. Listen before you save.",
  errVideo: "This video could not be rendered — your file is still here. Try again.",
  waveLabel: "Waveform of your file",
  trySample: "Try a sample file",
  sampleCredit: "Sample: \"Maple Leaf Rag\" played by Scott Joplin (1916 piano roll) — public domain recording.",

  // paywall cards (the pricing contract's entry offer: Pro's $2 first month)
  offerButton: "Get Pro — $2 first month",
  offerTerms: "Then $4.99/mo. Cancel anytime.",
  offerTitle: "Your louder file is saved — Pro goes further",
  offerBulletSize: "Files up to 2 GB — the free plan stops at 500 MB",
  offerBulletContainer: "Keep MOV, MKV, AVI and WebM exactly as they are",
  offerBulletBatch: "Up to 10 files per task and 20 saved presets",
  limitSizeTitle: "This file is over the free plan's size limit",
  limitSizeWorkaround: "Trim it under 500 MB and boost it for free.",
  boostLevel: "Boost level",
  readoutUnit: "% volume",
  preset50: "+50 %",
  preset2: "2×",
  preset3: "3×",
  presetMax: "Max",
  meterAfter: "Level after boost",
  safeLimit: "safe limit",
  clipnote: "Past the mark, a limiter keeps the boost from clipping.",
  boostingLine: "Boosting gain…",
  dropLine: "Drop a quiet audio or video file here, or choose one from your device. It never leaves your browser.",
  dlHint: "The download button lights up once a file is loaded.",
  resultSaved: "Saved",
  abOriginal: "Original",
  abBoosted: "Boosted",
  exportOriginal: "Export original format",
  limitFilesTitle: "1 source file per task on the free plan — save it as MP3 and WAV",
  limitFilesWorkaround: "Boost files one at a time free — Pro boosts 10 per task.",
  limitContainerTitle: "Original video format is a Pro export",
  limitContainerWorkaround: "MP4 is the free export — Pro keeps MOV, MKV, AVI and WebM as they are.",

  // loudness normalizer
  normFileLabel: "Audio or video file",
  normChoose: "Choose file",
  normHint: "MP3, WAV, M4A, OGG, FLAC, MP4 or WebM. Nothing is uploaded.",
  normReading: "Reading your file…",
  normMeasured: "Measured loudness",
  normAfter: "After",
  normTarget: "Target loudness",
  normTargetGeneral: "general",
  normTargetPodcast: "YouTube / podcasts",
  normTargetBroadcast: "broadcast",
  normGainLine: "Gain applied: {pct} ({db}) to land on {target} LUFS.",
  normClipLine:
    "This target may sound off: the file's peaks would pass 0 dBFS, so the limiter holds them and the loudest moments can sound a little squeezed. A quieter target, or a file with more headroom, stays cleaner. The download still runs — you decide.",
  normRendering: "Normalizing…",
  normEncoding: "Encoding…",
  normRun: "Download normalized file",
  normAgain: "Save again",
  normResult: "Normalized result, listen here",
  errNormRead: "That file could not be read. It may be corrupt, or it is not a supported audio format.",
  errNormRun: "The file could not be normalized. Try it again, or pick a different file.",

  // account page
  accountFactsTitle: "What your plan allows",
  accountPlan: "Plan",
  accountFilesPerTask: "Files per task",
  accountMaxFile: "Largest file",
  accountExports: "Exports",
  accountManage: "Manage subscription",
  accountUpgrade: "See plans",
  accountSignedOutNote:
    "You are not signed in. The tool runs on the free plan here — the numbers below are what you get without an account.",
  accountSignedInNote: "These limits follow your account on every device you sign in from.",

  // contact form
  formEmail: "Your email",
  formMessage: "Message",
  formSend: "Send message",
  formSending: "Sending…",
  formSent: "Message stored — thank you. We read every message and reply where a reply is useful.",
  formError: "The message could not be stored. Write to hello@volumebooster.shop instead.",
  formHint: "Tell us what you tried to boost and what went wrong, if something did.",

  // sign-in result notice (shown on /account/ after the Google redirect)
  signinNoticeOkTitle: "You are signed in",
  signinNoticeOkBody: "Your Google account is active. Your plan and the limits it carries show below — and the tool now runs with them.",
  signinNoticeErrTitle: "Sign-in did not complete",
  signinNoticeErrBody: "The sign-in was interrupted or timed out, so you are still signed out. Nothing was changed — try again below.",
  signinNoticeRetry: "Try signing in again",
  signinNoticeDismiss: "Dismiss",
} satisfies Record<string, string>;

export type UiStringKey = keyof typeof primary;
export type UiStrings = Record<UiStringKey, string>;

/** Each secondary language, keyed by its locale code ("es", "pt"). Written
 * for that market, not translated word for word. A key left out shows the
 * primary text. */
const secondary: Record<string, Partial<UiStrings>> = {};

export function uiStringsFor(language: string): UiStrings {
  return { ...primary, ...(secondary[language] ?? {}) };
}
