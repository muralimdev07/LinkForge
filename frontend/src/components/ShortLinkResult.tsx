import { useState } from 'react';
import type { LinkItem } from '../types/links.types';

interface ShortLinkResultProps {
  link: LinkItem;
}

export function ShortLinkResult({ link }: ShortLinkResultProps) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(link.shortUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section className="result-card" aria-label="Generated short link">
      <div className="result-header">
        <span className="status-badge status-connected">Short Link Ready</span>
        {link.title && <span className="result-title">{link.title}</span>}
      </div>

      <div className="result-url-row">
        <a
          href={link.shortUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="short-url-link"
        >
          {link.shortUrl}
        </a>
        <button
          type="button"
          className="copy-button"
          onClick={() => {
            void handleCopy();
          }}
        >
          {copied ? 'Copied!' : 'Copy URL'}
        </button>
      </div>

      <p className="result-original-url">
        Destination: <span>{link.originalUrl}</span>
      </p>
    </section>
  );
}
