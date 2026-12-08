"use client";

import { useState } from "react";
import type { FormEvent } from "react";

/** The contact form: posts to the site's own Worker, which stores the message
 * in D1 and answers with a line the status line shows. */
export default function ContactForm({ action }: { action: string }) {
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    setStatus("Sending…");
    try {
      const response = await fetch(action, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: String(data.get("name") ?? ""),
          email: String(data.get("email") ?? ""),
          message: String(data.get("message") ?? ""),
          path: window.location.pathname,
        }),
      });
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      if (response.ok) {
        setStatus("Message stored — we reply to your email.");
        form.reset();
      } else {
        setStatus(body?.error ? `Could not store the message: ${body.error}` : "Could not store the message. Please try again.");
      }
    } catch {
      setStatus("Could not reach the server. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form data-shipsite-contact onSubmit={onSubmit} className="contact-form">
      <div className="form-field">
        <label htmlFor="contact-name">Your name</label>
        <input id="contact-name" type="text" name="name" required maxLength={120} autoComplete="name" placeholder="Alex" />
      </div>
      <div className="form-field">
        <label htmlFor="contact-email">Your email</label>
        <input id="contact-email" type="email" name="email" required autoComplete="email" placeholder="you@example.com" />
      </div>
      <div className="form-field">
        <label htmlFor="contact-message">Message</label>
        <textarea id="contact-message" name="message" required rows={6} placeholder="What can we help with?" />
      </div>
      <button type="submit" className="btn-primary" disabled={busy} aria-busy={busy}>
        {busy ? "Sending…" : "Send message"}
      </button>
      <p data-shipsite-status role="status" aria-live="polite" className="status-line">
        {status}
      </p>
    </form>
  );
}
