import LegalPage from "./LegalPage";

/** Refunds: how to ask for one, what to include (shared legal composition). */
export default function RefundPage(props: Parameters<typeof LegalPage>[0]) {
  return <LegalPage {...props} />;
}
