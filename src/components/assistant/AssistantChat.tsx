import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Send, Sparkles } from 'lucide-react';
import { clsx } from 'clsx';
import { useTripStore } from '@/store/useTripStore';
import { slotConfidence } from '@/services/slots';
import { fmtClock } from '@/lib/time';
import { useT } from '@/i18n/useT';

// Example chips follow the active language (T8) — keys, not hardcoded English.
const SUGGESTION_KEYS = ['chat.chip1', 'chat.chip2', 'chat.chip3'];

export function AssistantChat() {
  const chat = useTripStore((s) => s.chat);
  const sendChat = useTripStore((s) => s.sendChat);
  const chatSlots = useTripStore((s) => s.chatSlots);
  const [text, setText] = useState('');
  const endRef = useRef<HTMLDivElement>(null);
  const { t } = useT();

  const hasSlots = Object.keys(chatSlots).length > 0;
  const conf = slotConfidence(chatSlots);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chat.length]);

  const submit = () => {
    const txt = text.trim();
    if (!txt) return;
    setText('');
    void sendChat(txt);
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 border-b border-white/5 px-4 py-3">
        <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-brand/15 text-brand-400">
          <Sparkles size={16} />
        </div>
        <div>
          <div className="text-sm font-semibold text-white">{t('assistant.title')}</div>
          <div className="text-[11px] text-slate-400">{t('assistant.subtitle')}</div>
        </div>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
        {chat.map((m) => (
          <motion.div
            key={m.id}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className={clsx('flex', m.role === 'user' ? 'justify-end' : 'justify-start')}
          >
            <div
              className={clsx(
                'max-w-[88%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed',
                m.role === 'user'
                  ? 'bg-brand text-white'
                  : 'border border-white/10 bg-white/[0.04] text-slate-200'
              )}
            >
              {m.text}
              {m.tripCreated && (
                <div className="mt-2 rounded-lg bg-risk-safe/15 px-2 py-1 text-[11px] text-risk-safe">
                  {t('assistant.guardianActive')}
                </div>
              )}
            </div>
          </motion.div>
        ))}
        <div ref={endRef} />
      </div>

      <div className="border-t border-white/5 px-4 py-3">
        {/* Progressive-certainty status (T6): confidence + which slots are missing */}
        {hasSlots && (
          <div className="mb-2 flex flex-wrap items-center gap-1.5 text-[11px]">
            <span
              className={
                'chip !py-0.5 ' +
                (conf.level === 'high'
                  ? '!border-risk-safe/40 !text-risk-safe'
                  : conf.level === 'med'
                    ? '!border-brand/40 !text-brand-400'
                    : '!border-risk-soon/40 !text-risk-soon')
              }
            >
              {t(conf.level === 'high' ? 'conf.high' : conf.level === 'med' ? 'conf.med' : 'conf.low')}
            </span>
            {conf.missing.length > 0 && (
              <span className="text-slate-500">
                {t('chat.missing', { list: conf.missing.map((k) => t('slot.' + k)).join(' · ') })}
              </span>
            )}
          </div>
        )}
        <div className="mb-2 flex flex-wrap gap-1.5">
          {SUGGESTION_KEYS.map((k) => (
            <button key={k} onClick={() => void sendChat(t(k))} className="chip hover:bg-white/10">
              {t(k)}
            </button>
          ))}
        </div>
        <div className="flex items-end gap-2">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                submit();
              }
            }}
            rows={1}
            placeholder={t('assistant.placeholder')}
            className="input max-h-28 flex-1 resize-none"
          />
          <button onClick={submit} className="btn-primary !px-3" title={t('common.open')}>
            <Send size={16} />
          </button>
        </div>
        <div className="mt-2 text-[10px] text-slate-600">
          {t('assistant.updated', { time: fmtClock(new Date().toISOString()) })}
        </div>
      </div>
    </div>
  );
}
