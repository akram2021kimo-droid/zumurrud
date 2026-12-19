package com.zamurrada.app

import android.app.Notification
import android.app.PendingIntent
import android.app.Service
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Color
import android.graphics.PixelFormat
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.provider.Settings
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.app.NotificationCompat
import org.json.JSONArray
import org.json.JSONObject

/**
 * خدمة Foreground مستمرة لتطبيق زمردة:
 * - تبقى فعّالة في الخلفية حتى بعد إغلاق جميع النوافذ من الشاشة الرئيسية (START_STICKY).
 * - تراقب التطبيق المفتوح حالياً (عبر UsageStatsManager) وتقارنه بقائمة الألعاب/التطبيقات المختارة.
 * - تعرض نافذة السؤال فوق اللعبة (SYSTEM_ALERT_WINDOW) ولا تسمح بإغلاقها إلا بعد الإجابة الصحيحة.
 * - تطبّق محرك ArabicEvaluator نفسه مع التلميحات الفورية لـ (ال) والمؤقت الزمني (360 / عدد الكلمات).
 */
class OverlayForegroundService : Service() {

    private lateinit var windowManager: WindowManager
    private val handler = Handler(Looper.getMainLooper())
    private var overlayView: View? = null
    private var isShowingOverlay = false
    private var lastQuestionShownAt = 0L
    private var currentQuestionIndex = 0
    private var currentErrors = 0
    private var overlayStartAt = 0L
    private var hintCountdownRunnable: Runnable? = null

    private val pollRunnable = object : Runnable {
        override fun run() {
            checkForegroundGameAndPrompt()
            handler.postDelayed(this, POLL_INTERVAL_MS)
        }
    }

    override fun onCreate() {
        super.onCreate()
        windowManager = getSystemService(Context.WINDOW_SERVICE) as WindowManager
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val notification = buildNotification()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(
                NOTIFICATION_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
            )
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }
        handler.removeCallbacks(pollRunnable)
        handler.post(pollRunnable)
        return START_STICKY
    }

    override fun onDestroy() {
        handler.removeCallbacks(pollRunnable)
        removeOverlay()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun buildNotification(): Notification {
        val openIntent = Intent(this, MainActivity::class.java)
        val pendingOpen = PendingIntent.getActivity(
            this,
            0,
            openIntent,
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        return NotificationCompat.Builder(this, ZamurradaApplication.CHANNEL_ID)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(getString(R.string.overlay_notification_title))
            .setContentText(getString(R.string.overlay_notification_text))
            .setOngoing(true)
            .setContentIntent(pendingOpen)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .build()
    }

    private fun getForegroundPackage(): String? {
        val usageStats =
            getSystemService(Context.USAGE_STATS_SERVICE) as? UsageStatsManager ?: return null
        val end = System.currentTimeMillis()
        val start = end - 15_000L
        val stats = usageStats.queryUsageStats(UsageStatsManager.INTERVAL_DAILY, start, end)
        if (stats.isNullOrEmpty()) return null
        return stats.maxByOrNull { it.lastTimeUsed }?.packageName
    }

    private fun checkForegroundGameAndPrompt() {
        if (isShowingOverlay) return
        if (!Settings.canDrawOverlays(this)) return

        val prefs = getSharedPreferences(BootReceiver.PREFS_NAME, Context.MODE_PRIVATE)
        if (!prefs.getBoolean(BootReceiver.KEY_SERVICE_ENABLED, false)) return

        val intervalMs = prefs.getLong(KEY_INTERVAL_MS, DEFAULT_INTERVAL_MS)
        if (System.currentTimeMillis() - lastQuestionShownAt < intervalMs) return

        val selectedPackages = prefs.getStringSet(KEY_SELECTED_PACKAGES, emptySet()) ?: emptySet()
        if (selectedPackages.isEmpty()) return

        val activePkg = getForegroundPackage() ?: return
        if (activePkg == packageName) return
        if (!selectedPackages.contains(activePkg)) return

        val questions = loadQuestions(prefs.getString(KEY_QUESTIONS_JSON, "[]") ?: "[]")
        if (questions.isEmpty()) return

        val q = questions[currentQuestionIndex % questions.size]
        currentQuestionIndex++
        showOverlayQuestion(q.first, q.second)
    }

    private fun loadQuestions(rawJson: String): List<Pair<String, String>> {
        return try {
            val arr = JSONArray(rawJson)
            val list = mutableListOf<Pair<String, String>>()
            for (i in 0 until arr.length()) {
                val obj = arr.getJSONObject(i)
                val prompt = obj.optString("prompt").trim()
                val answer = obj.optString("answer").trim()
                if (prompt.isNotEmpty() && answer.isNotEmpty()) {
                    list.add(prompt to answer)
                }
            }
            list
        } catch (_: Exception) {
            emptyList()
        }
    }

    private fun showOverlayQuestion(prompt: String, targetAnswer: String) {
        if (overlayView != null) return
        isShowingOverlay = true
        currentErrors = 0
        overlayStartAt = System.currentTimeMillis()

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setBackgroundColor(Color.parseColor("#E60F2922"))
            setPadding(48, 64, 48, 64)
            layoutDirection = View.LAYOUT_DIRECTION_RTL
        }

        val card = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.WHITE)
            setPadding(48, 48, 48, 48)
        }

        val titleView = TextView(this).apply {
            text = "زمردة — أجب للمتابعة"
            textSize = 18f
            setTextColor(Color.parseColor("#047857"))
        }

        val promptView = TextView(this).apply {
            text = prompt
            textSize = 20f
            setTextColor(Color.parseColor("#0F2922"))
            setPadding(0, 24, 0, 24)
        }

        val feedbackView = TextView(this).apply {
            text = ""
            textSize = 15f
            setTextColor(Color.parseColor("#475D57"))
            setPadding(0, 8, 0, 16)
        }

        val hintView = TextView(this).apply {
            text = ""
            textSize = 14f
            setTextColor(Color.parseColor("#0369A1"))
            setPadding(0, 0, 0, 16)
        }

        val input = EditText(this).apply {
            hint = "اكتب الإجابة الصحيحة هنا"
            setTextColor(Color.parseColor("#0F2922"))
            setPadding(24, 24, 24, 24)
            gravity = Gravity.END
        }

        val submitBtn = Button(this).apply {
            text = "تحقّق من الإجابة"
            setBackgroundColor(Color.parseColor("#047857"))
            setTextColor(Color.WHITE)
        }

        fun cancelHintCountdown() {
            hintCountdownRunnable?.let { handler.removeCallbacks(it) }
            hintCountdownRunnable = null
        }

        submitBtn.setOnClickListener {
            val result = ArabicEvaluator.evaluateAnswer(targetAnswer, input.text.toString())
            if (result.isExactMatch) {
                cancelHintCountdown()
                val durationSec = ((System.currentTimeMillis() - overlayStartAt) / 1000L).toInt()
                recordAttempt(prompt, targetAnswer, durationSec, currentErrors)
                lastQuestionShownAt = System.currentTimeMillis()
                removeOverlay()
            } else {
                currentErrors++
                val summary = result.words.joinToString("  ·  ") { w ->
                    val label = when (w.grade) {
                        ArabicEvaluator.Grade.GREEN -> "أخضر ✓"
                        ArabicEvaluator.Grade.BLUE -> "أزرق △"
                        ArabicEvaluator.Grade.PINK -> "وردي ◆"
                        ArabicEvaluator.Grade.RED -> "أحمر ✕"
                    }
                    "${w.userWord.ifEmpty { "___" }} ($label)"
                }
                feedbackView.text = summary

                if (result.immediateAlHint != null) {
                    cancelHintCountdown()
                    hintView.text = result.immediateAlHint
                } else if (result.delayedHintText != null) {
                    cancelHintCountdown()
                    var remaining = result.delayedHintSeconds
                    val tick = object : Runnable {
                        override fun run() {
                            if (remaining <= 0) {
                                hintView.text = "تلميح: ${result.delayedHintText}"
                            } else {
                                hintView.text = "سيظهر تلميح بعد $remaining ثانية"
                                remaining--
                                handler.postDelayed(this, 1000L)
                            }
                        }
                    }
                    hintCountdownRunnable = tick
                    handler.post(tick)
                } else {
                    cancelHintCountdown()
                    hintView.text = ""
                }
            }
        }

        card.addView(titleView)
        card.addView(promptView)
        card.addView(input)
        card.addView(feedbackView)
        card.addView(hintView)
        card.addView(submitBtn)
        root.addView(card)

        val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        } else {
            @Suppress("DEPRECATION")
            WindowManager.LayoutParams.TYPE_PHONE
        }

        val params = WindowManager.LayoutParams(
            WindowManager.LayoutParams.MATCH_PARENT,
            WindowManager.LayoutParams.MATCH_PARENT,
            type,
            WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or
                WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON,
            PixelFormat.TRANSLUCENT
        )

        overlayView = root
        windowManager.addView(root, params)
    }

    private fun recordAttempt(prompt: String, answer: String, durationSec: Int, errors: Int) {
        val prefs = getSharedPreferences(BootReceiver.PREFS_NAME, Context.MODE_PRIVATE)
        val raw = prefs.getString(KEY_ATTEMPTS_JSON, "[]") ?: "[]"
        val arr = try {
            JSONArray(raw)
        } catch (_: Exception) {
            JSONArray()
        }
        val entry = JSONObject().apply {
            put("questionPrompt", prompt)
            put("correctAnswer", answer)
            put("durationSec", durationSec)
            put("errorCount", errors)
            put("solvedAt", System.currentTimeMillis())
        }
        arr.put(entry)
        prefs.edit().putString(KEY_ATTEMPTS_JSON, arr.toString()).apply()
    }

    private fun removeOverlay() {
        hintCountdownRunnable?.let { handler.removeCallbacks(it) }
        hintCountdownRunnable = null
        overlayView?.let {
            try {
                windowManager.removeView(it)
            } catch (_: Exception) {
            }
        }
        overlayView = null
        isShowingOverlay = false
    }

    companion object {
        const val NOTIFICATION_ID = 7001
        const val POLL_INTERVAL_MS = 3_000L
        const val DEFAULT_INTERVAL_MS = 5 * 60 * 1000L
        const val KEY_INTERVAL_MS = "interval_ms"
        const val KEY_SELECTED_PACKAGES = "selected_packages"
        const val KEY_QUESTIONS_JSON = "questions_json"
        const val KEY_ATTEMPTS_JSON = "attempts_json"
    }
}
