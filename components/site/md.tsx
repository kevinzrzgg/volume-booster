import Link from "next/link";
import type { ReactNode } from "react";

// Render the inline markdown the frozen copy uses (links and nothing else).
// The copy is approved prose; this only turns [text](/href/) into a real link.
export function md(text: string): ReactNode {
  const parts = text.split(/(\[[^\]]+\]\([^)]+\))/g);
  return parts.map((part, index) => {
    const match = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (match) {
      return (
        <Link key={index} href={match[2]}>
          {match[1]}
        </Link>
      );
    }
    return <span key={index}>{part}</span>;
  });
}
