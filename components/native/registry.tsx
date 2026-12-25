import type { ComponentType } from "react";

import type { Route, SiteConfig } from "../../lib/site-config";

import type { PageContent } from "../../lib/content";

import HomePage from "./HomePage";
import AboutPage from "./AboutPage";
import AccountPage from "./AccountPage";
import ContactPage from "./ContactPage";
import CookiesPage from "./CookiesPage";
import ExtensionOrOnlinePage from "./ExtensionOrOnlinePage";
import IncreaseMp3VolumePage from "./IncreaseMp3VolumePage";
import LoudnessNormalizerPage from "./LoudnessNormalizerPage";
import MakeAudioLouderPage from "./MakeAudioLouderPage";
import PricingPage from "./PricingPage";
import PrivacyPage from "./PrivacyPage";
import RefundPage from "./RefundPage";
import TermsPage from "./TermsPage";
import VideoVolumeBoosterPage from "./VideoVolumeBoosterPage";
import WhyAudioClipsPage from "./WhyAudioClipsPage";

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
  "/account/": AccountPage,
  "/contact/": ContactPage,
  "/cookies/": CookiesPage,
  "/extension-or-online/": ExtensionOrOnlinePage,
  "/increase-mp3-volume/": IncreaseMp3VolumePage,
  "/loudness-normalizer/": LoudnessNormalizerPage,
  "/make-audio-louder/": MakeAudioLouderPage,
  "/pricing/": PricingPage,
  "/privacy/": PrivacyPage,
  "/refund/": RefundPage,
  "/terms/": TermsPage,
  "/video-volume-booster/": VideoVolumeBoosterPage,
  "/why-audio-clips/": WhyAudioClipsPage,
};

