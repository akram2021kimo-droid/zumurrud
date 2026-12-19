import type {
  AlDefinitenessIssue,
  AnswerEvaluation,
  WordEvaluation,
  WordMatchGrade,
} from './types';

export const MIN_HINT_SECONDS = 15;
export const MAX_HINT_SECONDS = 180;

const ARABIC_DIACRITICS_RE = /[\u064B-\u065F\u0670\u06D6-\u06ED]/g;
const TATWEEL_RE = /\u0640/g;
const PUNCTUATION_RE = /[.,،؛:?؟!"'()[\]{}«»\-–—_…/\\]+/g;

/**
 * تطبيع النص العربي وفق قواعد زمردة:
 * - إزالة التشكيل والتطويل وعلامات الترقيم
 * - توحيد الهمزات على الألف (أ / إ / آ <-> ا)
 * - توحيد التاء المربوطة والمفتوحة في نهاية الكلمة (ة <-> ت)
 */
export function normalizeArabicWord(raw: string): string {
  let word = raw
    .trim()
    .replace(ARABIC_DIACRITICS_RE, '')
    .replace(TATWEEL_RE, '')
    .replace(PUNCTUATION_RE, '');

  // توحيد الهمزات على الألف
  word = word.replace(/[أإآٱ]/g, 'ا');

  // تجاوز نهاية الكلمة بين التاء المربوطة (ة) والتاء المفتوحة (ت) والعكس
  if (word.endsWith('ة')) {
    word = word.slice(0, -1) + 'ت';
  }

  return word;
}

export function tokenizeArabicText(text: string): string[] {
  return text
    .trim()
    .replace(ARABIC_DIACRITICS_RE, '')
    .replace(TATWEEL_RE, '')
    .split(/\s+/)
    .map((token) => token.replace(PUNCTUATION_RE, '').trim())
    .filter((token) => token.length > 0);
}

/**
 * حساب مسافة التحرير (Levenshtein) لكشف خطأ الحرف الواحد (مختلف / ناقص / زائد)
 */
export function computeLevenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  const prev = new Array<number>(n + 1);
  const curr = new Array<number>(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;

  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(
        curr[j - 1] + 1, // إدراج
        prev[j] + 1, // حذف
        prev[j - 1] + cost // استبدال
      );
    }
    for (let j = 0; j <= n; j++) prev[j] = curr[j];
  }

  return prev[n];
}

/**
 * كشف خطأ (ال) التعريف في بداية الكلمة فقط (إضافة أو حذف)
 */
export function detectAlDefinitenessIssue(
  normTarget: string,
  normUser: string
): AlDefinitenessIssue {
  if (!normTarget || !normUser || normTarget === normUser) {
    return null;
  }
  if (normTarget.startsWith('ال') && normTarget.slice(2) === normUser && normUser.length > 0) {
    return 'missing_al';
  }
  if (normUser.startsWith('ال') && normUser.slice(2) === normTarget && normTarget.length > 0) {
    return 'extra_al';
  }
  return null;
}

/**
 * عدد المقاطع (المتتاليات) المتفرقة من المواضع الخاطئة
 * مثال على (الهلال):
 * - (الهلمن): مواضع الخطأ [4, 5] -> مقطع واحد (متجاور) -> وردي
 * - (المنال): مواضع الخطأ [2, 3] -> مقطع واحد (متجاور) -> وردي
 * - (الغلام): مواضع الخطأ [2, 5] -> مقطعان (متفرقان) -> أحمر
 */
function countContiguousRuns(indices: number[]): number {
  if (indices.length === 0) return 0;
  let runs = 1;
  for (let i = 1; i < indices.length; i++) {
    if (indices[i] - indices[i - 1] > 1) {
      runs++;
    }
  }
  return runs;
}

/**
 * حساب مدة التلميح بالثواني عند وجود خطأ بكلمة واحدة أو أقل:
 * المعادلة: 360 / عدد كلمات الإجابة الكاملة
 * مع حدود دنيا (15 ثانية) وعليا (180 ثانية)
 */
export function computeHintDelaySeconds(totalTargetWords: number): number {
  const safeCount = Math.max(1, totalTargetWords);
  const raw = 360 / safeCount;
  return Math.round(Math.min(MAX_HINT_SECONDS, Math.max(MIN_HINT_SECONDS, raw)));
}

/**
 * تقييم كلمة واحدة حسب الموضع والتسلسل:
 * - مطابقة صحيحة -> أخضر (green)
 * - خطأ بحرف واحد (مختلف/ناقص/زائد) -> أزرق (blue)
 * - خطأ بأقل من نصف الكلمة وأكثر من حرف (متصل موضعياً) -> وردي (pink)
 * - خطأ كامل أو يساوي/يتجاوز نصف الكلمة أو فروق متفرقة جوهرية -> أحمر (red)
 */
export function evaluateSingleWord(
  targetWord: string,
  userWord: string,
  index = 0
): WordEvaluation {
  const normTarget = normalizeArabicWord(targetWord);
  const normUser = normalizeArabicWord(userWord);
  const alIssue = detectAlDefinitenessIssue(normTarget, normUser);

  if (!normUser) {
    return {
      index,
      targetWord,
      normalizedTarget: normTarget,
      userWord,
      normalizedUser: normUser,
      grade: 'red',
      editDistance: normTarget.length,
      positionalDiffIndices: Array.from({ length: normTarget.length }, (_, i) => i),
      errorRuns: normTarget.length > 0 ? 1 : 0,
      alIssue: null,
      reason: 'كلمة مفقودة',
    };
  }

  // 1) مطابقة تامة بعد التطبيع
  if (normTarget === normUser) {
    return {
      index,
      targetWord,
      normalizedTarget: normTarget,
      userWord,
      normalizedUser: normUser,
      grade: 'green',
      editDistance: 0,
      positionalDiffIndices: [],
      errorRuns: 0,
      alIssue: null,
      reason: 'مطابقة صحيحة',
    };
  }

  const editDistance = computeLevenshteinDistance(normTarget, normUser);
  const maxLen = Math.max(normTarget.length, normUser.length);
  const positionalDiffIndices: number[] = [];

  for (let i = 0; i < maxLen; i++) {
    if (normTarget[i] !== normUser[i]) {
      positionalDiffIndices.push(i);
    }
  }

  const errorRuns = countContiguousRuns(positionalDiffIndices);

  // 2) خطأ بحرف واحد فقط (استبدال أو نقص أو زيادة) -> أزرق
  if (editDistance === 1) {
    let reason = 'خطأ في حرف واحد';
    if (normUser.length < normTarget.length) reason = 'نقص حرف واحد';
    else if (normUser.length > normTarget.length) reason = 'زيادة حرف واحد';
    else reason = 'اختلاف حرف واحد';

    return {
      index,
      targetWord,
      normalizedTarget: normTarget,
      userWord,
      normalizedUser: normUser,
      grade: 'blue',
      editDistance,
      positionalDiffIndices,
      errorRuns,
      alIssue,
      reason,
    };
  }

  // 3) تقييم الخطأ النسبي والموضعي
  const half = maxLen / 2;
  const effectiveDiffs =
    normTarget.length === normUser.length
      ? positionalDiffIndices.length
      : Math.min(positionalDiffIndices.length, editDistance);

  let grade: WordMatchGrade;
  let reason: string;

  if (effectiveDiffs >= half || positionalDiffIndices.length >= maxLen) {
    // يساوي أو يتجاوز نصف الكلمة -> أحمر
    grade = 'red';
    reason = 'خطأ يساوي أو يتجاوز نصف الكلمة';
  } else if (normTarget.length === normUser.length && errorRuns > 1) {
    // أخطاء متفرقة في مواضع غير متجاورة (مثل الغلام مقابل الهلال) -> أحمر
    grade = 'red';
    reason = 'أخطاء موضعّية متفرقة تغيّر بنية الكلمة';
  } else if (normTarget.length !== normUser.length && editDistance >= half) {
    grade = 'red';
    reason = 'اختلاف جوهري في طول وتسلسل الكلمة';
  } else {
    // أكثر من حرف وأقل من نصف الكلمة في موضع متقارب (مثل الهلمن / المنال مقابل الهلال) -> وردي
    grade = 'pink';
    reason = 'خطأ بأقل من نصف الكلمة في مواضع متقاربة';
  }

  // حالة (ال) التعريف: تظل ملونة حسب التقييم مع إرجاع alIssue للتلميح الفوري
  if (alIssue === 'missing_al') {
    reason = 'نقص (ال) التعريف في بداية الكلمة';
  } else if (alIssue === 'extra_al') {
    reason = 'زيادة (ال) التعريف في بداية الكلمة';
  }

  return {
    index,
    targetWord,
    normalizedTarget: normTarget,
    userWord,
    normalizedUser: normUser,
    grade,
    editDistance,
    positionalDiffIndices,
    errorRuns,
    alIssue,
    reason,
  };
}

function buildDelayedHintForWord(evalWord: WordEvaluation): string {
  const target = evalWord.targetWord;
  const normTarget = evalWord.normalizedTarget;
  const normUser = evalWord.normalizedUser;

  if (evalWord.alIssue === 'missing_al') {
    return `راجع بداية الكلمة رقم ${evalWord.index + 1}: أضف (ال) التعريف.`;
  }
  if (evalWord.alIssue === 'extra_al') {
    return `راجع بداية الكلمة رقم ${evalWord.index + 1}: احذف (ال) التعريف الزائدة.`;
  }
  if (!normUser) {
    return `توجد كلمة ناقصة في الموضع ${evalWord.index + 1} تبدأ بحرف «${target[0]}» وعدد حروفها ${normTarget.length}.`;
  }
  if (normUser.length < normTarget.length) {
    return `الكلمة رقم ${evalWord.index + 1} تنقصها ${normTarget.length - normUser.length} حرف/أحرف، وعدد حروفها الصحيح ${normTarget.length}.`;
  }
  if (normUser.length > normTarget.length) {
    return `الكلمة رقم ${evalWord.index + 1} فيها ${normUser.length - normTarget.length} حرف/أحرف زائدة، وعدد حروفها الصحيح ${normTarget.length}.`;
  }

  const firstDiffIdx = evalWord.positionalDiffIndices[0] ?? 0;
  const targetChar = normTarget[firstDiffIdx] ?? '';
  const positionNumber = firstDiffIdx + 1;
  return `في الكلمة رقم ${evalWord.index + 1}، راجع الحرف رقم ${positionNumber} (الحرف الصحيح هو «${targetChar}»).`;
}

/**
 * تقييم إجابة كاملة (كلمة واحدة أو عدة كلمات)
 */
export function evaluateAnswer(
  targetAnswer: string,
  userAnswer: string
): AnswerEvaluation {
  const targetTokens = tokenizeArabicText(targetAnswer);
  const userTokens = tokenizeArabicText(userAnswer);

  const words: WordEvaluation[] = targetTokens.map((targetWord, idx) => {
    const userWord = userTokens[idx] ?? '';
    return evaluateSingleWord(targetWord, userWord, idx);
  });

  const extraUserWords =
    userTokens.length > targetTokens.length
      ? userTokens.slice(targetTokens.length)
      : [];

  const wrongWords = words.filter((w) => w.grade !== 'green');
  const wrongWordCount = wrongWords.length + extraUserWords.length;
  const isExactMatch = targetTokens.length > 0 && wrongWordCount === 0;

  // كشف خطأ (ال) التعريف لتقديم تلميح فوري
  const alWord = wrongWords.find((w) => w.alIssue !== null) ?? null;
  let immediateAlHint: string | null = null;
  if (alWord) {
    if (alWord.alIssue === 'missing_al') {
      immediateAlHint = `تلميح فوري: راجع إضافة (ال) التعريف في بداية الكلمة «${alWord.userWord}».`;
    } else if (alWord.alIssue === 'extra_al') {
      immediateAlHint = `تلميح فوري: راجع حذف (ال) التعريف من بداية الكلمة «${alWord.userWord}».`;
    }
  }

  const totalTargetWords = targetTokens.length;
  const delayedHintSeconds = computeHintDelaySeconds(totalTargetWords);
  const eligibleForDelayedHint =
    !isExactMatch && wrongWordCount > 0 && wrongWordCount <= 1 && !immediateAlHint;

  let delayedHintText: string | null = null;
  if (eligibleForDelayedHint) {
    if (wrongWords.length === 1) {
      delayedHintText = buildDelayedHintForWord(wrongWords[0]);
    } else if (extraUserWords.length === 1) {
      delayedHintText = `الإجابة تحتوي على كلمة زائدة في النهاية: «${extraUserWords[0]}».`;
    }
  }

  return {
    isExactMatch,
    words,
    extraUserWords,
    wrongWordCount,
    totalTargetWords,
    immediateAlHint,
    eligibleForDelayedHint,
    delayedHintSeconds,
    delayedHintText,
  };
}

export const GRADE_META: Record<
  WordMatchGrade,
  {
    label: string;
    shortLabel: string;
    textClass: string;
    bgClass: string;
    borderClass: string;
    badgeSymbol: string;
  }
> = {
  green: {
    label: 'مطابقة صحيحة',
    shortLabel: 'أخضر',
    textClass: 'text-emerald-800',
    bgClass: 'bg-emerald-50',
    borderClass: 'border-emerald-300',
    badgeSymbol: '✓',
  },
  blue: {
    label: 'خطأ بحرف واحد',
    shortLabel: 'أزرق',
    textClass: 'text-sky-800',
    bgClass: 'bg-sky-50',
    borderClass: 'border-sky-300',
    badgeSymbol: '△',
  },
  pink: {
    label: 'خطأ جزئي متقارب',
    shortLabel: 'وردي',
    textClass: 'text-pink-800',
    bgClass: 'bg-pink-50',
    borderClass: 'border-pink-300',
    badgeSymbol: '◆',
  },
  red: {
    label: 'خطأ كبير أو متفرق',
    shortLabel: 'أحمر',
    textClass: 'text-red-800',
    bgClass: 'bg-red-50',
    borderClass: 'border-red-300',
    badgeSymbol: '✕',
  },
};

export const HILAL_REFERENCE_CASES: Array<{
  input: string;
  expectedGrade: WordMatchGrade;
  note: string;
}> = [
  { input: 'الهلام', expectedGrade: 'blue', note: 'اختلاف حرف واحد في الموضع الأخير' },
  { input: 'الهيلن', expectedGrade: 'red', note: '3 اختلافات من 6 (يساوي نصف الكلمة)' },
  { input: 'الغلام', expectedGrade: 'red', note: 'خطآن متفرقان (هـ/غ و ل/م) يغيّران بنية الكلمة' },
  { input: 'الهلمن', expectedGrade: 'pink', note: 'خطآن متجاوران (أقل من نصف الكلمة)' },
  { input: 'المنال', expectedGrade: 'pink', note: 'خطآن متجاوران في وسط الكلمة (أقل من النصف)' },
  { input: 'الهلال', expectedGrade: 'green', note: 'مطابقة تامة' },
];
