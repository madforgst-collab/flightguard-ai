import type { ReactNode } from 'react';
import { clsx } from 'clsx';

interface Props {
  icon: ReactNode;
  label: string;
  value: string;
  sub?: string;
  accent?: string;
}

export function MetricCard({ icon, label, value, sub, accent }: Props) {
  return (
    <div className="glass flex flex-col gap-2 p-4">
      <div className="flex items-center gap-2 text-slate-400">
        <span className="text-brand-400">{icon}</span>
        <span className="text-[11px] font-semibold uppercase tracking-wide">{label}</span>
      </div>
      <div className="text-xl font-bold text-white" style={accent ? { color: accent } : undefined}>
        {value}
      </div>
      {sub && <div className="text-xs text-slate-400">{sub}</div>}
    </div>
  );
}

export function SectionTitle({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <h3 className={clsx('text-xs font-semibold uppercase tracking-widest text-slate-500', className)}>
      {children}
    </h3>
  );
}
