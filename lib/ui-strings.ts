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

  // tool
  dropTitle: "Choose an audio or video file",
  dropHint: "MP3, WAV, M4A, FLAC, MP4 or WebM",
  dropButton: "Choose file",
  dropChange: "Choose a different file",
  notReady: "Choose a file first",
  prepare: "Prepare download",
  working: "Reading your file…",
  encodingMp3: "Encoding MP3…",
  encodingWav: "Encoding WAV…",
  downloadMp3: "Download MP3",
  downloadWav: "Download WAV",
  downloadNote: "Download MP3 or WAV — rendered right here in your browser, never uploaded.",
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
  errNotMedia: "That file is not an audio or video file. Choose MP3, WAV, M4A, FLAC, MP4 or WebM.",
  videoNote: "Video sound extracted — the download keeps the audio as MP3 or WAV.",
  errDecode: "This file could not be decoded in your browser. Try MP3, WAV, M4A, MP4 or WebM.",
  errTooLarge: "This file is over 200 MB. Trim it or pick a smaller one.",
  waveLabel: "Waveform of your file",
  moreOptions: "More options",
  trySample: "Try a sample file",
  sampleCredit: "Sample: \"Maple Leaf Rag\" played by Scott Joplin (1916 piano roll) — public domain recording.",
  footLine: "Processed on your device — nothing is uploaded.",

  // contact form
  formEmail: "Your email",
  formMessage: "Message",
  formSend: "Send message",
  formSending: "Sending…",
  formSent: "Message stored — thank you. We read every message and reply where a reply is useful.",
  formError: "The message could not be stored. Write to hello@volumebooster.app instead.",
  formHint: "Tell us what you tried to boost and what went wrong, if something did.",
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
