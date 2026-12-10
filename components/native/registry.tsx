import type { ComponentType } from "react";

import type { Route, SiteConfig } from "../../lib/site-config";

import type { PageContent } from "../../lib/content";

import HomePage from "./HomePage";
import AboutPage from "./AboutPage";
import ContactPage from "./ContactPage";
import PrivacyPage from "./PrivacyPage";
import TermsPage from "./TermsPage";
import LoudnessNormalizerPage from "./LoudnessNormalizerPage";
import VideoVolumeBoosterPage from "./VideoVolumeBoosterPage";
import MakeAudioLouderPage from "./MakeAudioLouderPage";
import WhyAudioClipsPage from "./WhyAudioClipsPage";
import ExtensionOrOnlinePage from "./ExtensionOrOnlinePage";

// AUTO-COMPOSED by the per-route native authoring pass — entries are
// merged per route from each accepted patch; hand edits are overwritten.
// An unregistered route renders the deterministic composition.

export type NativeRouteProps = {
  route: Route;
  content: PageContent;
  config: SiteConfig;
};

export const nativeRoutes: Record<string, ComponentType<NativeRouteProps>> = {
  "/": HomePage,
  "/about/": AboutPage,
  "/contact/": ContactPage,
  "/privacy/": PrivacyPage,
  "/terms/": TermsPage,
  "/loudness-normalizer/": LoudnessNormalizerPage,
  "/video-volume-booster/": VideoVolumeBoosterPage,
  "/make-audio-louder/": MakeAudioLouderPage,
  "/why-audio-clips/": WhyAudioClipsPage,
  "/extension-or-online/": ExtensionOrOnlinePage,
};

