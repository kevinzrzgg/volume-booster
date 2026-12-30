"use client";

import { useEffect, useState } from "react";

/** English copy for a plan checkout that did not open, by reason code. */
const MESSAGES: Record<string, string> = {
  checkout_paused:
    "Checkout is paused while payment is under review. Nothing was charged — it will open again when the review finishes.",
  payment_not_connected: "Purchases are temporarily unavailable. You can stay here and try again later.",
  unknown_plan: "That plan is not available. Choose Pro monthly or Pro yearly and try again.",
  product_missing: "Purchases are temporarily unavailable. You can stay here and try again later.",
  checkout_failed: "Checkout could not open. Nothing was charged. Try again in a moment.",
  coupon_unavailable:
    "The $1 first-month offer is temporarily unavailable; you would be charged $6/mo. Nothing was charged — please try again later.",
  storage_failed: "Checkout could not open. Nothing was charged. Try again in a moment.",
  mismatch:
    "We could not match this payment to your checkout. Nothing was granted — please contact us before paying again.",
  refunded: "That payment was refunded, so the plan was not activated.",
};

const FALLBACK = "Checkout could not open. Nothing was charged. Try again in a moment.";

export function CheckoutNotice() {
  const [message, setMessage] = useState("");

  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("checkout") !== "error") return;
    const reason = url.searchParams.get("reason") ?? "";
    setMessage(MESSAGES[reason] ?? FALLBACK);
    url.searchParams.delete("checkout");
    url.searchParams.delete("reason");
    const next = url.pathname + (url.search ? url.search : "") + url.hash;
    window.history.replaceState(null, "", next);
  }, []);

  if (!message) return null;
  return (
    <p className="checkout-notice" role="alert" data-shipsite-checkout-notice="">
      {message}
    </p>
  );
}
