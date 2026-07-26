import { clsx } from 'clsx';
import type { ReactNode } from 'react';

interface Props {
  children: ReactNode;
  className?: string;
  glow?: 'safe' | 'soon' | 'now' | 'miss' | null;
  as?: 'div' | 'section' | 'article';
}

export function GlassCard({ children, className, glow, as = 'div' }: Props) {
  const Tag = as;
  return (
    <Tag
      className={clsx(
        'glass p-5',
        glow && `glow-${glow}`,
        className
      )}
    >
      {children}
    </Tag>
  );
}
