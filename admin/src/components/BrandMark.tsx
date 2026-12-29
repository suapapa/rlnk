import { LinkSimple } from '@phosphor-icons/react';

export function BrandMark({ size = 28 }: { size?: number }) {
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--accent-soft)] text-[var(--accent-strong)]"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <LinkSimple size={Math.round(size * 0.58)} weight="bold" />
    </span>
  );
}
