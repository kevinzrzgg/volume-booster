import LegalPage from "./LegalPage";

/** Cookie policy: the policy sections, set as prose (shared legal composition). */
export default function CookiesPage(props: Parameters<typeof LegalPage>[0]) {
  return <LegalPage {...props} />;
}
