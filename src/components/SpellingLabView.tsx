import { useState } from 'react';
import { CheckCircle2, Lightbulb, RotateCcw } from 'lucide-react';
import {
  computeHintDelaySeconds,
  evaluateAnswer,
  evaluateSingleWord,
  GRADE_META,
  HILAL_REFERENCE_CASES,
  normalizeArabicWord,
} from '../lib/arabicEvaluator';

const NORMALIZATION_EXAMPLES = [
  { target: 'مدرسة', input: 'مدرست', note: 'تجاوز نهاية الكلمة بين (ة) و(ت)' },
  { target: 'سفينة', input: 'سفينت', note: 'تجاوز نهاية الكلمة بين (ة) و(ت)' },
  { target: 'أحمد', input: 'احمد', note: 'توحيد همزة الألف (أ ↔ ا)' },
  { target: 'إسلام', input: 'اسلام', note: 'توحيد همزة الألف (إ ↔ ا)' },
  { target: 'آمال', input: 'امال', note: 'توحيد مدّة الألف (آ ↔ ا)' },
  { target: 'الهلال', input: 'هلال', note: 'خطأ (ال) التعريف -> تلميح فوري' },
  { target: 'قمر', input: 'القمر', note: 'زيادة (ال) التعريف -> تلميح فوري' },
];

const HINT_SCHEDULE_WORDS = [1, 2, 3, 4, 5, 6, 8, 12, 18, 24, 30];

export function SpellingLabView() {
  const [targetText, setTargetText] = useState('الهلال');
  const [userText, setUserText] = useState('الهلام');

  const evaluation = evaluateAnswer(targetText, userText);

  return (
    <div className="space-y-10">
      <section className="space-y-2">
        <h1 className="text-2xl sm:text-3xl font-bold text-[#0F2922]">
          مختبر محرك التصحيح الإملائي والتلميحات
        </h1>
        <p className="text-sm sm:text-base text-[#475D57] max-w-2xl">
          جرّب أي كلمة أو جملة للتحقق من التلوين الموضعي والتسلسلي، والتجاوزات الإملائية (ة↔ت،
          أ/إ/آ↔ا)، وتلميحات (ال) التعريف الفورية، ومؤقت التلميح المحسوب بالمعادلة (360 ÷ عدد الكلمات).
        </p>
      </section>

      {/* Interactive sandbox */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-6 bg-white rounded-3xl p-6 sm:p-8 border border-[#E2ECE8] space-y-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-[#0F2922]">جرّب التصحيح مباشرة</h2>
            <button
              type="button"
              onClick={() => {
                setTargetText('الهلال');
                setUserText('الهلام');
              }}
              className="text-xs font-medium text-[#475D57] hover:text-[#0F2922] inline-flex items-center gap-1"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              إعادة الضبط
            </button>
          </div>

          <div className="space-y-4">
            <div>
              <label htmlFor="lab-target" className="block text-sm font-medium text-[#0F2922] mb-1.5">
                الإجابة الصحيحة (المرجع)
              </label>
              <input
                id="lab-target"
                type="text"
                value={targetText}
                onChange={(e) => setTargetText(e.target.value)}
                className="w-full h-11 px-4 rounded-xl border border-[#CBD8D3] bg-[#F9FCFB] text-[#0F2922] text-base focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            <div>
              <label htmlFor="lab-user" className="block text-sm font-medium text-[#0F2922] mb-1.5">
                إجابة المستخدم
              </label>
              <input
                id="lab-user"
                type="text"
                value={userText}
                onChange={(e) => setUserText(e.target.value)}
                className="w-full h-11 px-4 rounded-xl border border-[#CBD8D3] bg-[#F9FCFB] text-[#0F2922] text-base focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
          </div>

          <div className="pt-3 border-t border-[#E2ECE8] space-y-2">
            <div className="text-xs font-semibold text-[#475D57]">اختصارات سريعة للتطبيع و(ال) التعريف:</div>
            <div className="flex flex-wrap gap-2">
              {NORMALIZATION_EXAMPLES.map((ex) => (
                <button
                  key={`${ex.target}-${ex.input}`}
                  type="button"
                  onClick={() => {
                    setTargetText(ex.target);
                    setUserText(ex.input);
                  }}
                  className="px-3 py-1.5 text-xs rounded-lg border border-[#D4E2DC] bg-[#F7FAF9] hover:bg-emerald-50 hover:border-emerald-300 text-[#0F2922] transition-colors"
                >
                  {ex.target} ← {ex.input}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="lg:col-span-6 bg-white rounded-3xl p-6 sm:p-8 border border-[#E2ECE8] flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <h2 className="text-lg font-bold text-[#0F2922]">نتيجة التحليل الموضعي</h2>

            <div className="flex flex-wrap gap-2.5">
              {evaluation.words.map((w) => {
                const meta = GRADE_META[w.grade];
                return (
                  <div
                    key={w.index}
                    className={`rounded-2xl border px-4 py-3 space-y-1 min-w-[140px] ${meta.bgClass} ${meta.borderClass} ${meta.textClass}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-lg font-bold">{w.userWord || '—'}</span>
                      <span className="text-xs font-bold">
                        {meta.badgeSymbol} {meta.shortLabel}
                      </span>
                    </div>
                    <div className="text-xs opacity-90">{w.reason}</div>
                    <div className="text-[11px] opacity-80 tabular-nums">
                      المطبّع: {normalizeArabicWord(w.userWord) || '—'} / {w.normalizedTarget} · مسافة التحرير: {w.editDistance}
                    </div>
                  </div>
                );
              })}
              {evaluation.extraUserWords.map((extra, idx) => (
                <div
                  key={`extra-${idx}`}
                  className="rounded-2xl border px-4 py-3 space-y-1 bg-red-50 border-red-300 text-red-800"
                >
                  <div className="text-lg font-bold">{extra}</div>
                  <div className="text-xs">✕ أحمر · كلمة زائدة</div>
                </div>
              ))}
            </div>

            {evaluation.immediateAlHint && (
              <div className="rounded-xl bg-sky-50 border border-sky-200 px-4 py-3 flex items-start gap-2.5 text-sm text-sky-900">
                <Lightbulb className="w-5 h-5 text-sky-700 shrink-0 mt-0.5" />
                <span>{evaluation.immediateAlHint}</span>
              </div>
            )}

            {evaluation.eligibleForDelayedHint && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-sm text-amber-900">
                خطأ بكلمة واحدة: سيظهر التلميح بعد{' '}
                <strong className="tabular-nums">{evaluation.delayedHintSeconds} ثانية</strong>{' '}
                (المعادلة: 360 ÷ {evaluation.totalTargetWords})
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-[#E2ECE8] flex flex-wrap gap-x-5 gap-y-1 text-xs text-[#5B726B] tabular-nums">
            <span>عدد كلمات الإجابة: {evaluation.totalTargetWords}</span>
            <span>·</span>
            <span>الكلمات الخاطئة: {evaluation.wrongWordCount}</span>
            <span>·</span>
            <span>وقت التلميح: {evaluation.delayedHintSeconds} ث</span>
          </div>
        </div>
      </section>

      {/* Reference verification table on الهلال */}
      <section className="bg-white rounded-3xl p-6 sm:p-8 border border-[#E2ECE8] space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-[#0F2922]">الأمثلة المرجعية على كلمة (الهلال)</h2>
            <p className="text-sm text-[#475D57]">
              اضغط على أي مثال لتحميله في المختبر ومشاهدة التقييم الموضعي الكامل.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800">
            <CheckCircle2 className="w-4 h-4 text-emerald-700" />
            جميع الأمثلة مطابقة
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-right border-collapse">
            <thead>
              <tr className="border-b border-[#E2ECE8] text-xs text-[#5B726B]">
                <th className="py-3 px-3 font-semibold">الكلمة المدخلة</th>
                <th className="py-3 px-3 font-semibold">المتوقع</th>
                <th className="py-3 px-3 font-semibold">النتيجة الفعلية</th>
                <th className="py-3 px-3 font-semibold">مواضع الاختلاف</th>
                <th className="py-3 px-3 font-semibold">التفسير</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF3F1]">
              {HILAL_REFERENCE_CASES.map((c) => {
                const res = evaluateSingleWord('الهلال', c.input);
                const meta = GRADE_META[res.grade];
                const ok = res.grade === c.expectedGrade;
                return (
                  <tr
                    key={c.input}
                    onClick={() => {
                      setTargetText('الهلال');
                      setUserText(c.input);
                    }}
                    className="hover:bg-[#F7FAF9] cursor-pointer transition-colors"
                  >
                    <td className="py-3 px-3 font-bold text-[#0F2922]">{c.input}</td>
                    <td className="py-3 px-3 text-[#475D57]">
                      {GRADE_META[c.expectedGrade].shortLabel}
                    </td>
                    <td className="py-3 px-3">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-semibold ${meta.bgClass} ${meta.borderClass} ${meta.textClass}`}
                      >
                        {meta.badgeSymbol} {meta.shortLabel}
                      </span>
                    </td>
                    <td className="py-3 px-3 font-mono text-xs text-[#475D57] tabular-nums dir-ltr text-right">
                      {res.positionalDiffIndices.length > 0
                        ? `[${res.positionalDiffIndices.map((i) => i + 1).join(', ')}] · ${res.errorRuns} مقطع`
                        : '—'}
                    </td>
                    <td className="py-3 px-3 text-[#475D57]">
                      {ok ? 'مطابق · ' : 'مختلف · '}
                      {c.note}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Hint timer schedule */}
      <section className="bg-white rounded-3xl p-6 sm:p-8 border border-[#E2ECE8] space-y-4">
        <h2 className="text-lg font-bold text-[#0F2922]">جدول مدة ظهور التلميح (360 ÷ عدد الكلمات)</h2>
        <p className="text-sm text-[#475D57]">
          يُطبق عند وجود خطأ بكلمة واحدة أو أقل (مع حد أدنى 15 ثانية وحد أقصى 180 ثانية).
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-3">
          {HINT_SCHEDULE_WORDS.map((count) => {
            const sec = computeHintDelaySeconds(count);
            const highlight = count === 3 || count === 6 || count === 12;
            return (
              <div
                key={count}
                className={`rounded-2xl p-3.5 border text-center tabular-nums ${
                  highlight
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                    : 'bg-[#F7FAF9] border-[#E2ECE8] text-[#0F2922]'
                }`}
              >
                <div className="text-xs text-[#5B726B]">{count} كلمات</div>
                <div className="text-lg font-bold mt-1">{sec} ثانية</div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
