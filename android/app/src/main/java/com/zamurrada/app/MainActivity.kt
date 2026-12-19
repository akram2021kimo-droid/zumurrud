package com.zamurrada.app

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.webkit.WebViewAssetLoader
import org.json.JSONArray
import org.json.JSONObject

/**
 * النشاط الرئيسي لتطبيق زمردة:
 * - يقدّم الواجهة المدمجة (dist/) عبر WebViewAssetLoader على نطاق HTTPS محلي آمن
 *   (appassets.androidplatform.net) لضمان عمل ES Modules و localStorage و Web Crypto (SHA-256)
 *   وجميع الصور بدون إنترنت (Offline-first).
 * - يربط مفتاح (التشغيل) والألعاب المختارة والأسئلة بخدمة OverlayForegroundService.
 */
class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private lateinit var assetLoader: WebViewAssetLoader

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        requestNotificationPermissionIfNeeded()

        assetLoader = WebViewAssetLoader.Builder()
            .setDomain(APP_ASSET_DOMAIN)
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        webView = WebView(this)
        setContentView(webView)

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            cacheMode = WebSettings.LOAD_DEFAULT
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
        }

        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView,
                request: WebResourceRequest
            ): WebResourceResponse? {
                return assetLoader.shouldInterceptRequest(request.url)
            }
        }

        webView.addJavascriptInterface(ZamurradaBridge(this), "ZamurradaAndroid")

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) {
                    webView.goBack()
                } else {
                    finish()
                }
            }
        })

        // تحميل ملفات الويب المدمجة محلياً (Offline-first) من assets/public/
        webView.loadUrl("https://$APP_ASSET_DOMAIN/assets/public/index.html")
    }

    private fun requestNotificationPermissionIfNeeded() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = ContextCompat.checkSelfPermission(
                this,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
            if (!granted) {
                ActivityCompat.requestPermissions(
                    this,
                    arrayOf(Manifest.permission.POST_NOTIFICATIONS),
                    REQ_POST_NOTIFICATIONS
                )
            }
        }
    }

    inner class ZamurradaBridge(private val context: Context) {

        @JavascriptInterface
        fun setServiceEnabled(enabled: Boolean) {
            runOnUiThread {
                val prefs = context.getSharedPreferences(BootReceiver.PREFS_NAME, Context.MODE_PRIVATE)
                prefs.edit().putBoolean(BootReceiver.KEY_SERVICE_ENABLED, enabled).apply()
                val intent = Intent(context, OverlayForegroundService::class.java)
                if (enabled) {
                    if (!Settings.canDrawOverlays(context)) {
                        requestOverlayPermission()
                        return@runOnUiThread
                    }
                    ContextCompat.startForegroundService(context, intent)
                } else {
                    context.stopService(intent)
                }
            }
        }

        @JavascriptInterface
        fun syncConfig(intervalMs: Long, selectedPackagesJson: String, questionsJson: String) {
            val prefs = context.getSharedPreferences(BootReceiver.PREFS_NAME, Context.MODE_PRIVATE)
            val set = mutableSetOf<String>()
            try {
                val arr = JSONArray(selectedPackagesJson)
                for (i in 0 until arr.length()) {
                    set.add(arr.getString(i))
                }
            } catch (_: Exception) {
            }
            prefs.edit()
                .putLong(OverlayForegroundService.KEY_INTERVAL_MS, intervalMs)
                .putStringSet(OverlayForegroundService.KEY_SELECTED_PACKAGES, set)
                .putString(OverlayForegroundService.KEY_QUESTIONS_JSON, questionsJson)
                .apply()
        }

        @JavascriptInterface
        fun requestOverlayPermission() {
            runOnUiThread {
                val intent = Intent(
                    Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                    Uri.parse("package:${context.packageName}")
                ).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                context.startActivity(intent)
            }
        }

        @JavascriptInterface
        fun requestUsageStatsPermission() {
            runOnUiThread {
                val intent = Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                context.startActivity(intent)
            }
        }

        @JavascriptInterface
        fun getInstalledAppsJson(): String {
            val pm = context.packageManager
            val apps = pm.getInstalledApplications(0)
            val arr = JSONArray()
            for (info in apps) {
                if (pm.getLaunchIntentForPackage(info.packageName) == null) continue
                val obj = JSONObject()
                obj.put("packageName", info.packageName)
                obj.put("name", pm.getApplicationLabel(info).toString())
                arr.put(obj)
            }
            return arr.toString()
        }
    }

    companion object {
        private const val APP_ASSET_DOMAIN = "appassets.androidplatform.net"
        private const val REQ_POST_NOTIFICATIONS = 1001
    }
}
