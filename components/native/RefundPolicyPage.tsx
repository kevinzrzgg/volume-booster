import LegalPage from "./LegalPage";

/** Refund policy: the policy sections, set as prose (shared legal composition). */
export default function RefundPolicyPage(props: Parameters<typeof LegalPage>[0]) {
  return <LegalPage {...props} />;
}
