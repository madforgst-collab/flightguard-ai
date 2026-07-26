import { useNow } from '@/lib/useNow';
import { clsx } from 'clsx';

interface Props {
  targetIso: string;
  caption: string;
  color?: string;
  urgent?: boolean;
}

function parts(ms: number) {
  const abs = Math.abs(ms);
  const d = Math.floor(abs / 86400000);
  const h = Math.floor((abs % 86400000) / 3600000);
  const m = Math.floor((abs % 3600000) / 60000);
  const s = Math.floor((abs % 60000) / 1000);
  return { d, h, m, s, past: ms < 0 };
}

/** Large, live countdown — the visual centerpiece of the dashboard. */
export function CountdownTimer({ targetIso, caption, color = '#fff', urgent }: Props) {
  const now = useNow(1000);
  const { d, h, m, s, past } = parts(new Date(targetIso).getTime() - now.getTime());

  const hh = String(h).padStart(2, '0');
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  const display = d > 0 ? `${d}d ${hh}:${mm}:${ss}` : `${hh}:${mm}:${ss}`;

  return (
    <div className="flex flex-col items-center justify-center">
      <div
        className={clsx(
          'font-mono font-bold tabular-nums tracking-tight',
          urgent ? 'text-5xl sm:text-6xl' : 'text-4xl sm:text-5xl'
        )}
        style={{ color, textShadow: urgent ? `0 0 30px ${color}66` : undefined }}
      >
        {past && d === 0 ? '-' : ''}
        {display}
      </div>
      <div className="mt-1 text-xs font-medium uppercase tracking-widest text-slate-400">
        {caption}
      </div>
    </div>
  );
}
