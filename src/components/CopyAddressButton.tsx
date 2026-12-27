import { useState } from 'react';

interface CopyAddressButtonProps {
  address: string;
  label: string;
}

export function CopyAddressButton({ address, label }: CopyAddressButtonProps) {
  const [copied, setCopied] = useState(false);

  const handleCopyAddress = async () => {
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <button
      type="button"
      className={`copy-btn ${copied ? 'is-copied' : ''}`}
      onClick={() => void handleCopyAddress()}
      aria-label={copied ? 'Address copied' : label}
      title={label}
    >
      {copied ? 'Copied' : 'Copy'}
    </button>
  );
}
