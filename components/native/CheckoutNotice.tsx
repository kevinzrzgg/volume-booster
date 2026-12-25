"use client";

import { useEffect, useState } from "react";

/** English copy for a Get Pro (or any plan) checkout that did not open. */
const MESSAGES: Record<string, string> = {
  payment_not_connected: "Purchases are temporarily unavailable. You can stay here and try again later.",
  unknown_plan: "That plan is not available. Choose Free, Pro, Studio or Credit Pack and try again.",
  product_missing: "Purchases are temporarily unavailable. You can stay here and try again later.",
  checkout_failed: "Checkout could not open. Nothing was charged. Try Get Pro again in a moment.",
  coupon_unavailable:
    "The $2 first-month offer is temporarily unavailable; you would be charged $4.99/mo. Nothing was charged — please try again later.",
  storage_failed: "Checkout could not open. Nothing was charged. Try again in a moment.",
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
