import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Eye, EyeOff, Trash2, Wifi, X } from 'lucide-react';
import { getGeminiKey, setGeminiKey, testGeminiConnectivity } from '@/services/llm/gemini';
import { isForceL2, setForceL2 } from '@/services/llm/chain';
import { SKILL_PROMPT } from '@/services/llm/skillPrompt';
import { useT } from '@/i18n/useT';

/**
 * AI settings (T10): Gemini key input — masked, clearable, testable.
 * The key lives ONLY in localStorage; never in the repo, logs or
 * telemetry. The app is fully usable without it (L2/L3 always work),
 * so this dialog is an optional entry point, never a blocking prompt.
 * Also hosts the force-L2 rehearsal lock (T11).
 */
export function AiSettingsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useT();
  const [key, setKey] = useState(getGeminiKey() ?? '');
  const [show, setShow] = useState(false);
  const [forceL2, setForceL2State] = useState(isForceL2());
  const [testState, setTestState] = useState<'idle' | 'testing' | 'ok' | 'fail'>('idle');

  const save = (v: string) => {
    setKey(v);
    setGeminiKey(v.trim());
    setTestState('idle');
  };

  const runTest = async () => {
    setTestState('testing');
    const r = await testGeminiConnectivity();
    setTestState(r.ok ? 'ok' : 'fail');
  };

  const toggleForce = () => {
    const next = !forceL2;
    setForceL2State(next);
    setForceL2(next);
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.97 }}
            className="glass-strong relative z-10 w-full max-w-md p-6"
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-bold text-white">{t('aiset.title')}</h3>
              <button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10">
                <X size={18} />
              </button>
            </div>

            <label className="label">{t('aiset.keyLabel')}</label>
            <div className="flex gap-2">
              <input
                type={show ? 'text' : 'password'}
                className="input flex-1"
                placeholder={t('aiset.keyPlaceholder')}
                value={key}
                onChange={(e) => save(e.target.value)}
                autoComplete="off"
              />
              <button onClick={() => setShow(!show)} className="btn-ghost !px-3" title={t('aiset.reveal')}>
                {show ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
              <button onClick={() => save('')} className="btn-ghost !px-3" title={t('aiset.clear')} disabled={!key}>
                <Trash2 size={15} />
              </button>
            </div>
            <div className="mt-2 flex items-center gap-2">
              <button onClick={runTest} className="btn-ghost !py-1.5 text-xs" disabled={!key || testState === 'testing'}>
                <Wifi size={13} />
                {testState === 'testing' ? t('aiset.testing') : t('aiset.test')}
              </button>
              {testState === 'ok' && <span className="text-xs text-risk-safe">{t('aiset.testOk')}</span>}
              {testState === 'fail' && <span className="text-xs text-risk-soon">{t('aiset.testFail')}</span>}
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-slate-500">{t('aiset.keyNote')}</p>

            <div className="mt-5 border-t border-white/5 pt-4">
              <button onClick={toggleForce} className="flex w-full items-center justify-between text-left">
                <div>
                  <div className="text-sm font-semibold text-white">{t('aiset.forceL2')}</div>
                  <div className="text-[11px] text-slate-500">{t('aiset.forceL2Desc')}</div>
                </div>
                <span
                  className={
                    'chip !py-0.5 ' +
                    (forceL2 ? '!border-risk-soon/40 !text-risk-soon' : '!border-risk-safe/40 !text-risk-safe')
                  }
                >
                  {forceL2 ? 'L2' : 'L1'}
                </span>
              </button>
              {!SKILL_PROMPT && (
                <p className="mt-2 text-[11px] text-slate-500">{t('aiset.noSkill')}</p>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
