import type { ComponentType } from "react";

import type { Route, SiteConfig } from "../../lib/site-config";

import type { PageContent } from "../../lib/content";

import HomePage from "./HomePage";
import JoinSongsPage from "./JoinSongsPage";
import JoinAudioOnlineFreeMp3Page from "./JoinAudioOnlineFreeMp3Page";
import IncreaseMp3VolumePage from "./IncreaseMp3VolumePage";
import AccountPage from "./AccountPage";
import ContactPage from "./ContactPage";
import CookiesPage from "./CookiesPage";
import PricingPage from "./PricingPage";
import PrivacyPage from "./PrivacyPage";
import TermsPage from "./TermsPage";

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
  "/account/": AccountPage,
  "/join-2-mp3-songs-online/": JoinSongsPage,
  "/join-audio-online-free-mp3/": JoinAudioOnlineFreeMp3Page,
  "/increase-mp3-volume/": IncreaseMp3VolumePage,
  "/contact/": ContactPage,
  "/cookies/": CookiesPage,
  "/pricing/": PricingPage,
  "/privacy/": PrivacyPage,
  "/terms/": TermsPage,
};
