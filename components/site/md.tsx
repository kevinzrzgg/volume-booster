import Link from "next/link";
import type { ReactNode } from "react";

// Render the inline markdown the frozen copy uses (links and nothing else).
// The copy is approved prose; this only turns [text](/href/) into a real link.
export function md(text: string): ReactNode {
  const parts = text.split(/(\[[^\]]+\]\([^)]+\))/g);
  return parts.map((part, index) => {
    const match = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (match) {
      const href = match[2];
      // Outbound references render as plain anchors with rel, so crawlers
      // and readers both see them as external citations.
      if (/^https?:\/\//.test(href)) {
        return (
          <a key={index} href={href} rel="noopener noreferrer">
            {match[1]}
          </a>
        );
      }
      return (
        <Link key={index} href={href}>
          {match[1]}
        </Link>
      );
    }
    return <span key={index}>{part}</span>;
  });
}
