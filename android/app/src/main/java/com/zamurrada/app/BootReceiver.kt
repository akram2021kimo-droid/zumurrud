package com.zamurrada.app

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.core.content.ContextCompat

/**
 * يعيد تشغيل خدمة زمردة في الخلفية تلقائياً عند إعادة تشغيل الهاتف أو تحديث التطبيق
 * إذا كان خيار (التشغيل) مفعّلاً من قِبل المستخدم في الإعدادات.
 */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action ?: return
        if (action == Intent.ACTION_BOOT_COMPLETED || action == Intent.ACTION_MY_PACKAGE_REPLACED) {
            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val serviceEnabled = prefs.getBoolean(KEY_SERVICE_ENABLED, false)
            if (serviceEnabled) {
                val serviceIntent = Intent(context, OverlayForegroundService::class.java)
                ContextCompat.startForegroundService(context, serviceIntent)
            }
        }
    }

    companion object {
        const val PREFS_NAME = "zamurrada_prefs"
        const val KEY_SERVICE_ENABLED = "service_enabled"
    }
}
