"use client";

import { useState } from "react";

/**
 * The four pricing cards, per the owner's drawing of 2026-12-24: Free, Pro,
 * Studio and the one-time Credit Pack side by side. Pro and Studio each carry
 * their own Monthly / Yearly switch, and both of each card's checkout links
 * stay in the page's HTML — the switch only changes which one shows. Every
 * string arrives as a prop from the server page (the pricing contract's
 * figures live there, next to backend/plans.mjs), so what a card states is
 * exactly what checkout charges for that tier.
 */

export type PricingLabels = {
  monthly: string;
  yearly: string;
  group: string;
  mostPopular: string;
  onePayment: string;
};

export type PricingCardState = {
  amount: string;
  was?: string;
  period?: string;
  terms: string;
  save?: string;
  button: string;
  href: string;
  plan: string;
  offer?: string;
};

export type PricingCard = {
  name: string;
  plan?: string;
  chip?: "popular" | "one-payment";
  featured?: boolean;
  amount?: string;
  period?: string;
  terms?: string;
  features: string[];
  action?: { button: string; href: string; plan?: string; secondary?: boolean; offer?: string };
  states?: { month: PricingCardState; year: PricingCardState };
};

type Period = "month" | "year";

function BillingToggle({ idBase, value, onChange, labels }: {
  idBase: string;
  value: Period;
  onChange: (next: Period) => void;
  labels: PricingLabels;
}) {
  const options: readonly { key: Period; label: string }[] = [
    { key: "month", label: labels.monthly },
    { key: "year", label: labels.yearly },
  ];
  return (
    <fieldset className="ss-plan-periods plan-toggle" aria-label={labels.group}>
      {options.map((option) => (
        <label key={option.key}>
          <input
            type="radio"
            name={idBase}
            checked={value === option.key}
            onChange={() => onChange(option.key)}
          />
          {option.label}
        </label>
      ))}
    </fieldset>
  );
}

function PlanCard({ card, labels }: { card: PricingCard; labels: PricingLabels }) {
  const [period, setPeriod] = useState<Period>("month");
  const sub = card.states;
  const state = sub ? sub[period] : null;
  const view = state ?? {
    amount: card.amount ?? "",
    was: undefined as string | undefined,
    period: card.period,
    terms: card.terms ?? "",
    save: undefined as string | undefined,
  };
  return (
    <article
      className="ss-plan plan-card"
      data-featured={card.featured ? "" : undefined}
      data-plan={card.plan}
      data-period={sub ? period : undefined}
    >
      <div className="plan-top">
        <h3 className="ss-plan-name">{card.name}</h3>
        {card.chip ? (
          <span className="plan-chip" data-chip={card.chip}>
            {card.chip === "popular" ? labels.mostPopular : labels.onePayment}
          </span>
        ) : null}
      </div>
      {sub ? (
        <BillingToggle idBase={`${card.plan}-period`} value={period} onChange={setPeriod} labels={labels} />
      ) : null}
      <p className="ss-plan-price">
        <span className="ss-plan-amount">{view.amount}</span>
        {view.was ? <s className="plan-was">{view.was}</s> : null}
        {view.period ? <span className="ss-plan-period">{view.period}</span> : null}
      </p>
      {view.save ? <p className="plan-save">{view.save}</p> : null}
      <p className="ss-plan-terms">{view.terms}</p>
      <ul className="ss-plan-features">
        {card.features.map((feature) => (
          <li key={feature}>{feature}</li>
        ))}
      </ul>
      <div className="plan-actions">
        {sub ? (
          (["month", "year"] as const).map((which) => {
            const s = card.states![which];
            return (
              <a
                key={which}
                href={s.href}
                className="ss-primary"
                hidden={period !== which}
                data-shipsite-checkout
                data-product={s.plan}
                data-shipsite-cta
                data-shipsite-moment="page"
                data-shipsite-offer={s.offer}
              >
                {s.button}
              </a>
            );
          })
        ) : card.action?.secondary ? (
          <a href={card.action.href} className="ss-secondary">{card.action.button}</a>
        ) : (
          <a
            href={card.action?.href}
            className="ss-primary"
            data-shipsite-checkout
            data-product={card.action?.plan}
            data-shipsite-cta
            data-shipsite-moment="page"
            data-shipsite-offer={card.action?.offer}
          >
            {card.action?.button}
          </a>
        )}
      </div>
    </article>
  );
}

export function PricingCards({ cards, labels }: { cards: readonly PricingCard[]; labels: PricingLabels }) {
  return (
    <div className="ss-plans pricing-plans">
      {cards.map((card) => (
        <PlanCard key={card.name} card={card} labels={labels} />
      ))}
    </div>
  );
}
