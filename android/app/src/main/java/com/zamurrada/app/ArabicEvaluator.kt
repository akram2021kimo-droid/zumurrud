package com.zamurrada.app

import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * محرك التصحيح الإملائي والتلوين لتطبيق زمردة (مطابق 100% للنسخة التفاعلية):
 * - خطأ بحرف واحد (مختلف/ناقص/زائد) -> BLUE
 * - خطأ بأقل من نصف الكلمة وأكثر من حرف (مواضع متقاربة) -> PINK
 * - خطأ يساوي/يتجاوز نصف الكلمة أو أخطاء متفرقة -> RED
 * - مطابقة تامة بعد التطبيع -> GREEN
 */
object ArabicEvaluator {

    enum class Grade { GREEN, BLUE, PINK, RED }

    enum class AlIssue { NONE, MISSING_AL, EXTRA_AL }

    data class WordResult(
        val index: Int,
        val targetWord: String,
        val userWord: String,
        val grade: Grade,
        val editDistance: Int,
        val positionalDiffIndices: List<Int>,
        val errorRuns: Int,
        val alIssue: AlIssue,
        val reason: String
    )

    data class EvaluationResult(
        val isExactMatch: Boolean,
        val words: List<WordResult>,
        val extraUserWords: List<String>,
        val wrongWordCount: Int,
        val totalTargetWords: Int,
        val immediateAlHint: String?,
        val delayedHintSeconds: Int,
        val delayedHintText: String?
    )

    const val MIN_HINT_SECONDS = 15
    const val MAX_HINT_SECONDS = 180

    private val DIACRITICS_REGEX = Regex("[\\u064B-\\u065F\\u0670\\u06D6-\\u06ED]")
    private val TATWEEL_REGEX = Regex("\\u0640")
    private val PUNCT_REGEX = Regex("[.,،؛:?؟!\"'()\\[\\]{}«»\\-–—_…/\\\\]+")

    fun normalizeWord(raw: String): String {
        var word = raw.trim()
            .replace(DIACRITICS_REGEX, "")
            .replace(TATWEEL_REGEX, "")
            .replace(PUNCT_REGEX, "")
            .replace(Regex("[أإآٱ]"), "ا")

        if (word.endsWith("ة")) {
            word = word.dropLast(1) + "ت"
        }
        return word
    }

    fun tokenize(text: String): List<String> {
        return text.trim()
            .replace(DIACRITICS_REGEX, "")
            .replace(TATWEEL_REGEX, "")
            .split(Regex("\\s+"))
            .map { it.replace(PUNCT_REGEX, "").trim() }
            .filter { it.isNotEmpty() }
    }

    fun computeHintDelaySeconds(totalTargetWords: Int): Int {
        val safeCount = max(1, totalTargetWords)
        val raw = 360.0 / safeCount.toDouble()
        return min(MAX_HINT_SECONDS, max(MIN_HINT_SECONDS, raw.roundToInt()))
    }

    private fun levenshtein(a: String, b: String): Int {
        if (a.isEmpty()) return b.length
        if (b.isEmpty()) return a.length
        val prev = IntArray(b.length + 1) { it }
        val curr = IntArray(b.length + 1)
        for (i in 1..a.length) {
            curr[0] = i
            for (j in 1..b.length) {
                val cost = if (a[i - 1] == b[j - 1]) 0 else 1
                curr[j] = min(min(curr[j - 1] + 1, prev[j] + 1), prev[j - 1] + cost)
            }
            System.arraycopy(curr, 0, prev, 0, b.length + 1)
        }
        return prev[b.length]
    }

    private fun countRuns(indices: List<Int>): Int {
        if (indices.isEmpty()) return 0
        var runs = 1
        for (i in 1 until indices.size) {
            if (indices[i] - indices[i - 1] > 1) runs++
        }
        return runs
    }

    private fun detectAlIssue(normTarget: String, normUser: String): AlIssue {
        if (normTarget.isEmpty() || normUser.isEmpty() || normTarget == normUser) return AlIssue.NONE
        if (normTarget.startsWith("ال") && normTarget.substring(2) == normUser) return AlIssue.MISSING_AL
        if (normUser.startsWith("ال") && normUser.substring(2) == normTarget) return AlIssue.EXTRA_AL
        return AlIssue.NONE
    }

    fun evaluateWord(targetWord: String, userWord: String, index: Int = 0): WordResult {
        val normTarget = normalizeWord(targetWord)
        val normUser = normalizeWord(userWord)
        val alIssue = detectAlIssue(normTarget, normUser)

        if (normUser.isEmpty()) {
            return WordResult(
                index, targetWord, userWord, Grade.RED,
                normTarget.length, normTarget.indices.toList(),
                if (normTarget.isNotEmpty()) 1 else 0, AlIssue.NONE, "كلمة مفقودة"
            )
        }

        if (normTarget == normUser) {
            return WordResult(
                index, targetWord, userWord, Grade.GREEN,
                0, emptyList(), 0, AlIssue.NONE, "مطابقة صحيحة"
            )
        }

        val editDist = levenshtein(normTarget, normUser)
        val maxLen = max(normTarget.length, normUser.length)
        val diffIndices = mutableListOf<Int>()
        for (i in 0 until maxLen) {
            val tCh = normTarget.getOrNull(i)
            val uCh = normUser.getOrNull(i)
            if (tCh != uCh) diffIndices.add(i)
        }
        val runs = countRuns(diffIndices)

        if (editDist == 1) {
            val reason = when {
                normUser.length < normTarget.length -> "نقص حرف واحد"
                normUser.length > normTarget.length -> "زيادة حرف واحد"
                else -> "اختلاف حرف واحد"
            }
            return WordResult(index, targetWord, userWord, Grade.BLUE, editDist, diffIndices, runs, alIssue, reason)
        }

        val half = maxLen / 2.0
        val effectiveDiffs = if (normTarget.length == normUser.length) diffIndices.size else min(diffIndices.size, editDist)

        val (grade, defaultReason) = when {
            effectiveDiffs >= half || diffIndices.size >= maxLen ->
                Grade.RED to "خطأ يساوي أو يتجاوز نصف الكلمة"
            normTarget.length == normUser.length && runs > 1 ->
                Grade.RED to "أخطاء موضعية متفرقة تغيّر بنية الكلمة"
            normTarget.length != normUser.length && editDist >= half ->
                Grade.RED to "اختلاف جوهري في طول وتسلسل الكلمة"
            else ->
                Grade.PINK to "خطأ بأقل من نصف الكلمة في مواضع متقاربة"
        }

        val finalReason = when (alIssue) {
            AlIssue.MISSING_AL -> "نقص (ال) التعريف في بداية الكلمة"
            AlIssue.EXTRA_AL -> "زيادة (ال) التعريف في بداية الكلمة"
            AlIssue.NONE -> defaultReason
        }

        return WordResult(index, targetWord, userWord, grade, editDist, diffIndices, runs, alIssue, finalReason)
    }

    fun evaluateAnswer(targetAnswer: String, userAnswer: String): EvaluationResult {
        val targetTokens = tokenize(targetAnswer)
        val userTokens = tokenize(userAnswer)

        val results = targetTokens.mapIndexed { idx, t ->
            evaluateWord(t, userTokens.getOrNull(idx) ?: "", idx)
        }
        val extra = if (userTokens.size > targetTokens.size) {
            userTokens.subList(targetTokens.size, userTokens.size)
        } else emptyList()

        val wrong = results.filter { it.grade != Grade.GREEN }
        val wrongCount = wrong.size + extra.size
        val isExact = targetTokens.isNotEmpty() && wrongCount == 0

        val alWord = wrong.firstOrNull { it.alIssue != AlIssue.NONE }
        val alHint = when (alWord?.alIssue) {
            AlIssue.MISSING_AL -> "تلميح فوري: راجع إضافة (ال) التعريف في بداية الكلمة «${alWord.userWord}»."
            AlIssue.EXTRA_AL -> "تلميح فوري: راجع حذف (ال) التعريف من بداية الكلمة «${alWord.userWord}»."
            else -> null
        }

        val delaySec = computeHintDelaySeconds(targetTokens.size)
        val delayedHint = if (!isExact && wrongCount == 1 && alHint == null) {
            val w = wrong.firstOrNull()
            if (w != null) {
                val nt = normalizeWord(w.targetWord)
                val nu = normalizeWord(w.userWord)
                when {
                    nu.isEmpty() -> "توجد كلمة ناقصة في الموضع ${w.index + 1} تبدأ بحرف «${w.targetWord.first()}» وعدد حروفها ${nt.length}."
                    nu.length < nt.length -> "الكلمة رقم ${w.index + 1} تنقصها ${nt.length - nu.length} أحرف (عدد الحروف الصحيح ${nt.length})."
                    nu.length > nt.length -> "الكلمة رقم ${w.index + 1} فيها ${nu.length - nt.length} أحرف زائدة (عدد الحروف الصحيح ${nt.length})."
                    else -> {
                        val pos = w.positionalDiffIndices.firstOrNull() ?: 0
                        "في الكلمة رقم ${w.index + 1} راجع الحرف رقم ${pos + 1} (الصحيح: «${nt.getOrNull(pos) ?: ""}»)."
                    }
                }
            } else {
                "الإجابة تحتوي على كلمة زائدة في النهاية: «${extra.first()}»."
            }
        } else null

        return EvaluationResult(isExact, results, extra, wrongCount, targetTokens.size, alHint, delaySec, delayedHint)
    }
}
