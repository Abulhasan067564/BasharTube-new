import React from 'react';

export function BrandLogo({ size = 32, showWordmark = true }: { size?: number; showWordmark?: boolean }) {
  return (
    <span
      data-testid="bashartube-brand-ring"
      className="relative inline-flex items-center p-[2px] rounded-xl overflow-hidden whitespace-nowrap shrink-0"
    >
      <span
        aria-hidden="true"
        className="bashartube-color-spin pointer-events-none absolute top-1/2 left-1/2 w-[280px] h-[280px]"
      />
      <span className="relative z-10 inline-flex items-center gap-2 px-2 py-0.5 rounded-[10px] bg-white dark:bg-neutral-950">
        <span
          className="inline-flex items-center justify-center rounded-full overflow-hidden bg-black shrink-0"
          style={{ width: size, height: size }}
        >
          <img
            src="/assets/aistudio/e76a0f06-609b-472d-bc9e-60bb53d4ba6d_9db0120b.png"
            alt="BasharTube"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-center"
          />
        </span>
        {showWordmark && (
          <span className="font-display font-bold tracking-tight text-base sm:text-lg leading-none text-neutral-950 dark:text-white">
            Bashar<span className="text-rose-600 dark:text-rose-400">Tube</span>
          </span>
        )}
      </span>
    </span>
  );
}

export function AvatarImage({
  src,
  name,
  sizeClass = 'w-10 h-10',
}: {
  src?: string;
  name: string;
  sizeClass?: string;
}) {
  const initial = (name || 'B').trim().charAt(0).toUpperCase();
  if (src) {
    return (
      <img
        src={src}
        alt={name}
        referrerPolicy="no-referrer"
        className={`${sizeClass} rounded-full object-cover bg-neutral-200 dark:bg-neutral-800 shrink-0`}
      />
    );
  }
  return (
    <span
      className={`${sizeClass} rounded-full bg-rose-600 text-white font-display font-bold inline-flex items-center justify-center shrink-0 text-sm`}
      aria-label={name}
    >
      {initial}
    </span>
  );
}
