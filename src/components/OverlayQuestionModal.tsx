import { FormEvent, useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Clock, Lightbulb, Lock } from 'lucide-react';
import { evaluateAnswer, GRADE_META } from '../lib/arabicEvaluator';
import { formatDurationArabic, verifyPin } from '../lib/storage';
import type { AnswerEvaluation, QuestionItem } from '../lib/types';
import { AppLogo } from './AppLogo';

interface OverlayQuestionModalProps {
  question: QuestionItem;
  appName: string;
  pinHash: string | null;
  pinSalt: string | null;
  onSolved: (result: {
    questionId: string;
    durationSec: number;
    errorCount: number;
    usedHint: boolean;
  }) => void;
  onAdminEmergencyClose?: () => void;
}

export function OverlayQuestionModal({
  question,
  appName,
  pinHash,
  pinSalt,
  onSolved,
  onAdminEmergencyClose,
}: OverlayQuestionModalProps) {
  const [input, setInput] = useState('');
  const [evaluation, setEvaluation] = useState<AnswerEvaluation | null>(null);
  const [errorCount, setErrorCount] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [solved, setSolved] = useState(false);
  const [usedHint, setUsedHint] = useState(false);
  const [hintCountdown, setHintCountdown] = useState<number | null>(null);
  const [revealedDelayedHint, setRevealedDelayedHint] = useState<string | null>(null);
  const [showPinExit, setShowPinExit] = useState(false);
  const [pinAttempt, setPinAttempt] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);

  const startedAtRef = useRef<number>(Date.now());
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    const timer = window.setInterval(() => {
      if (!solved) {
        setElapsedSec(Math.floor((Date.now() - startedAtRef.current) / 1000));
      }
    }, 500);
    return () => window.clearInterval(timer);
  }, [solved]);

  useEffect(() => {
    if (hintCountdown === null || solved) return;
    if (hintCountdown <= 0) {
      if (evaluation?.delayedHintText) {
        setRevealedDelayedHint(evaluation.delayedHintText);
        setUsedHint(true);
      }
      setHintCountdown(null);
      return;
    }
    const id = window.setTimeout(() => {
      setHintCountdown((prev) => (prev === null ? null : prev - 1));
    }, 1000);
    return () => window.clearTimeout(id);
  }, [hintCountdown, solved, evaluation]);

  function handleCheck(e: FormEvent) {
    e.preventDefault();
    if (solved) return;

    const trimmed = input.trim();
    if (!trimmed) return;

    const result = evaluateAnswer(question.answer, trimmed);
    setEvaluation(result);

    if (result.isExactMatch) {
      const durationSec = Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000));
      setElapsedSec(durationSec);
      setSolved(true);
      setHintCountdown(null);
      window.setTimeout(() => {
        onSolved({
          questionId: question.id,
          durationSec,
          errorCount,
          usedHint: usedHint || Boolean(result.immediateAlHint),
        });
      }, 1250);
      return;
    }

    setErrorCount((prev) => prev + 1);

    if (result.immediateAlHint) {
      setUsedHint(true);
      setHintCountdown(null);
      setRevealedDelayedHint(null);
    } else if (result.eligibleForDelayedHint && result.delayedHintText) {
      setRevealedDelayedHint(null);
      if (hintCountdown === null) {
        setHintCountdown(result.delayedHintSeconds);
      }
    } else {
      setHintCountdown(null);
      setRevealedDelayedHint(null);
    }
  }

  async function handlePinExit(e: FormEvent) {
    e.preventDefault();
    if (!pinHash || !pinSalt || !onAdminEmergencyClose) return;
    const ok = await verifyPin(pinAttempt.trim(), pinHash, pinSalt);
    if (ok) {
      onAdminEmergencyClose();
    } else {
      setPinError('الرمز السري غير صحيح.');
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0B1F1A]/90 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="نافذة السؤال فوق اللعبة"
    >
      <div className="w-full max-w-xl bg-white rounded-3xl border border-[#DCE7E2] shadow-2xl overflow-hidden">
        {/* Top strip */}
        <div className="px-6 py-4 bg-[#F2F8F5] border-b border-[#E2ECE8] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <AppLogo size={32} className="rounded-lg" />
            <div className="min-w-0">
              <div className="text-sm font-bold text-[#0F2922] truncate">زمردة — أجب لمتابعة اللعب</div>
              <div className="text-xs text-[#475D57] truncate">
                فوق: {appName} · لا تُغلق النافذة إلا بالإجابة الصحيحة
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 text-xs font-medium text-[#354E47] shrink-0 tabular-nums">
            <span className="flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-emerald-700" />
              {formatDurationArabic(elapsedSec)}
            </span>
            <span aria-hidden="true">·</span>
            <span>الأخطاء: {errorCount}</span>
          </div>
        </div>

        {/* Body */}
        <div className="p-6 sm:p-8 space-y-6">
          <div className="space-y-2">
            <p className="text-xs text-[#5B726B]">
              عدد كلمات الإجابة المطلوبة: {evaluateAnswer(question.answer, '').totalTargetWords}
            </p>
            <h2 className="text-xl sm:text-2xl font-bold text-[#0F2922] leading-snug">
              {question.prompt}
            </h2>
          </div>

          {solved ? (
            <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-6 text-center space-y-2">
              <CheckCircle2 className="w-10 h-10 text-emerald-700 mx-auto" />
              <h3 className="text-lg font-bold text-emerald-900">إجابة صحيحة تماماً</h3>
              <p className="text-sm text-emerald-800 tabular-nums">
                المدة: {formatDurationArabic(elapsedSec)} · عدد الأخطاء: {errorCount} — جارٍ استئناف {appName}
              </p>
            </div>
          ) : (
            <form onSubmit={handleCheck} className="space-y-4">
              <div>
                <label htmlFor="overlay-answer" className="block text-sm font-medium text-[#0F2922] mb-2">
                  اكتب الإجابة الصحيحة
                </label>
                <input
                  ref={inputRef}
                  id="overlay-answer"
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="أدخل إجابتك هنا..."
                  autoComplete="off"
                  className="w-full h-12 px-4 rounded-xl border border-[#CBD8D3] bg-[#F9FCFB] text-[#0F2922] text-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
                />
              </div>

              <button
                type="submit"
                className="w-full h-12 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-base transition-colors"
              >
                تحقّق من الإجابة
              </button>
            </form>
          )}

          {/* Word-by-word color evaluation */}
          {evaluation && !solved && (
            <div className="space-y-4 pt-2 border-t border-[#E2ECE8]">
              <div className="space-y-2">
                <div className="text-xs font-semibold text-[#475D57]">
                  تقييم الإجابة كلمة بكلمة (حسب الموضع والتسلسل):
                </div>
                <div className="flex flex-wrap gap-2">
                  {evaluation.words.map((wordEval) => {
                    const meta = GRADE_META[wordEval.grade];
                    return (
                      <div
                        key={wordEval.index}
                        className={`px-3 py-2 rounded-xl border text-sm font-medium flex flex-col gap-0.5 ${meta.bgClass} ${meta.borderClass} ${meta.textClass}`}
                      >
                        <div className="flex items-center gap-1.5">
                          <span aria-hidden="true" className="font-bold">
                            {meta.badgeSymbol}
                          </span>
                          <span className="font-bold">{wordEval.userWord || 'كلمة ناقصة'}</span>
                        </div>
                        <span className="text-[11px] opacity-90">
                          {meta.shortLabel} · {wordEval.reason}
                        </span>
                      </div>
                    );
                  })}
                  {evaluation.extraUserWords.map((extra, i) => (
                    <div
                      key={`extra-${i}`}
                      className="px-3 py-2 rounded-xl border bg-red-50 border-red-300 text-red-800 text-sm font-medium flex flex-col gap-0.5"
                    >
                      <div className="flex items-center gap-1.5">
                        <span aria-hidden="true" className="font-bold">
                          ✕
                        </span>
                        <span className="font-bold">{extra}</span>
                      </div>
                      <span className="text-[11px] opacity-90">أحمر · كلمة زائدة</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Immediate (ال) hint */}
              {evaluation.immediateAlHint && (
                <div className="rounded-xl bg-sky-50 border border-sky-200 px-4 py-3 flex items-start gap-2.5 text-sm text-sky-900">
                  <Lightbulb className="w-5 h-5 text-sky-700 shrink-0 mt-0.5" />
                  <span>{evaluation.immediateAlHint}</span>
                </div>
              )}

              {/* Delayed hint timer */}
              {hintCountdown !== null && !evaluation.immediateAlHint && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 flex items-center justify-between gap-3 text-sm text-amber-900">
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 text-amber-700 shrink-0" />
                    <span>
                      سيظهر التلميح بعد <strong className="tabular-nums">{hintCountdown}</strong> ثانية
                      (المدة المحسوبة: 360 ÷ {evaluation.totalTargetWords})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setHintCountdown(0)}
                    className="text-xs font-semibold text-amber-800 underline underline-offset-4 whitespace-nowrap shrink-0"
                  >
                    إظهار الآن
                  </button>
                </div>
              )}

              {/* Revealed delayed hint */}
              {revealedDelayedHint && (
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 flex items-start gap-2.5 text-sm text-emerald-900">
                  <Lightbulb className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                  <span>
                    <strong>تلميح:</strong> {revealedDelayedHint}
                  </span>
                </div>
              )}

              {/* Color legend */}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#5B726B] pt-1">
                <span>✓ أخضر: مطابق</span>
                <span>△ أزرق: خطأ حرف واحد</span>
                <span>◆ وردي: خطأ أقل من النصف متقارب</span>
                <span>✕ أحمر: خطأ كبير أو متفرق</span>
              </div>
            </div>
          )}

          {/* Optional PIN-verified parent override only when a PIN is configured */}
          {!solved && onAdminEmergencyClose && pinHash && pinSalt && (
            <div className="pt-3 border-t border-[#E2ECE8]">
              {!showPinExit ? (
                <button
                  type="button"
                  onClick={() => setShowPinExit(true)}
                  className="text-xs text-[#5B726B] hover:text-[#0F2922] inline-flex items-center gap-1.5"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>إغلاق المعاينة بالرمز السري للإعدادات</span>
                </button>
              ) : (
                <form onSubmit={handlePinExit} className="flex items-center gap-2">
                  <input
                    type="password"
                    inputMode="numeric"
                    value={pinAttempt}
                    onChange={(e) => setPinAttempt(e.target.value)}
                    placeholder="أدخل الرمز السري"
                    className="h-10 px-3 rounded-lg border border-[#CBD8D3] text-sm w-40 dir-ltr text-center focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                  <button
                    type="submit"
                    className="h-10 px-4 rounded-lg bg-[#0F2922] text-white text-xs font-medium"
                  >
                    فك القفل
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowPinExit(false);
                      setPinError(null);
                    }}
                    className="h-10 px-3 text-xs text-[#5B726B]"
                  >
                    إلغاء
                  </button>
                  {pinError && (
                    <span className="text-xs text-red-700 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5" />
                      {pinError}
                    </span>
                  )}
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
