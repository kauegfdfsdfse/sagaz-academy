import { useState } from 'react';
import { Shield } from 'lucide-react';
import { sanitizeSafeUrl } from '../shared/pix';

interface SafeImageProps {
  src: string;
  alt: string;
  className?: string;
  fallbackTitle?: string;
}

export function SafeImage({ src, alt, className = '', fallbackTitle }: SafeImageProps) {
  const [failed, setFailed] = useState(false);
  const safeSrc = sanitizeSafeUrl(src);

  if (!safeSrc || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#141420] via-[#0E0E14] to-[#1D1233] text-zinc-400 ${className}`}
        role="img"
        aria-label={alt}
      >
        <Shield className="h-8 w-8 text-violet-400/70 mb-2" aria-hidden="true" />
        {fallbackTitle && (
          <span className="text-xs font-medium tracking-wide text-zinc-300 px-4 text-center">
            {fallbackTitle}
          </span>
        )}
      </div>
    );
  }

  return (
    <img
      src={safeSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
