/**
 * The pricing cards for the regenerated contract (monetization/1.3): three
 * separate cards — Pro monthly (featured), Pro yearly and Free (quiet, last).
 * No in-card billing switch: each card carries one price, so the page states
 * each tier's price exactly once and both billing periods stay visible at
 * every width. Every string arrives as a prop from the server page (the
 * contract's figures live there, next to backend/plans.mjs). Checkout is
 * held (SALES_OPEN=false), so the links carry no funnel attributes — the
 * Worker answers a click with the paused state and the page's CheckoutNotice
 * explains it.
 */

export type PricingLabels = {
  mostPopular: string;
};

export type PricingCard = {
  name: string;
  plan?: string;
  chip?: "popular";
  featured?: boolean;
  amount: string;
  was?: string;
  period?: string;
  terms?: string;
  save?: string;
  features: readonly string[];
  /** The card's one action, as a link — only when buying is open for this tier. */
  action?: { button: string; href: string; secondary?: boolean };
  /** Shown instead of an action while buying is closed: plain text, never a control. */
  comingSoon?: string;
};

function PlanCard({ card, labels }: { card: PricingCard; labels: PricingLabels }) {
  return (
    <article
      className="ss-plan plan-card"
      data-featured={card.featured ? "" : undefined}
      data-plan={card.plan}
    >
      <div className="plan-top">
        <h3 className="ss-plan-name">{card.name}</h3>
        {card.chip ? (
          <span className="plan-chip" data-chip={card.chip}>
            {labels.mostPopular}
          </span>
        ) : null}
      </div>
      <p className="ss-plan-price">
        <span className="ss-plan-amount">{card.amount}</span>
        {card.was ? <s className="plan-was">{card.was}</s> : null}
        {card.period ? <span className="ss-plan-period">{card.period}</span> : null}
      </p>
      {card.save ? <p className="plan-save">{card.save}</p> : null}
      {card.terms ? <p className="ss-plan-terms">{card.terms}</p> : null}
      <ul className="ss-plan-features">
        {card.features.map((feature) => (
          <li key={feature}>{feature}</li>
        ))}
      </ul>
      <div className="plan-actions">
        {card.action ? (
          <a
            href={card.action.href}
            className={card.action.secondary ? "ss-secondary" : "ss-primary"}
          >
            {card.action.button}
          </a>
        ) : (
          <p className="plan-soon">{card.comingSoon ?? "Coming soon"}</p>
        )}
      </div>
    </article>
  );
}

export function PricingCards({
  cards,
  labels,
}: {
  cards: readonly PricingCard[];
  labels: PricingLabels;
}) {
  return (
    <div className="ss-plans pricing-plans">
      {cards.map((card) => (
        <PlanCard key={card.name} card={card} labels={labels} />
      ))}
    </div>
  );
}
