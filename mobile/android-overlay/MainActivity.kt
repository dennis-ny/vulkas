package id.web.vulkas.app

import android.Manifest
import android.app.KeyguardManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.view.View
import android.view.WindowManager
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import com.getcapacitor.BridgeActivity
import org.json.JSONObject

class MainActivity : BridgeActivity() {
    companion object {
        private const val REQ_PERMISSIONS = 2026
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        registerPlugin(VulkasStatusNotificationPlugin::class.java)
        super.onCreate(savedInstanceState)

        applySafeAreaSystemBars()

        // Pastikan channel alarm & status aktif terdaftar sejak aplikasi dibuka pertama kali
        VulkasFirebaseMessagingService.ensureEmergencyChannel(this)
        VulkasFirebaseMessagingService.ensureStatusChannel(this)

        handleEmergencyIntent(intent)
        requestInitialPermissions()
    }

    /**
     * Terapkan safe-area padding native pada root container WebView agar konten
     * tidak pernah tertutup Status Bar, notch/punch-hole, maupun Navigation Bar
     * 3-tombol/gesture transparan (Android 11–16 / Edge-to-Edge API 35).
     */
    private fun applySafeAreaSystemBars() {
        val navyColor = Color.parseColor("#0F0B2C")
        WindowCompat.setDecorFitsSystemWindows(window, false)
        window.decorView.setBackgroundColor(navyColor)
        @Suppress("DEPRECATION")
        window.statusBarColor = navyColor
        @Suppress("DEPRECATION")
        window.navigationBarColor = navyColor

        val insetsController = WindowInsetsControllerCompat(window, window.decorView)
        insetsController.isAppearanceLightStatusBars = false
        insetsController.isAppearanceLightNavigationBars = false

        val rootContent = findViewById<View>(android.R.id.content) ?: return
        rootContent.setBackgroundColor(navyColor)
        ViewCompat.setOnApplyWindowInsetsListener(rootContent) { view, windowInsets ->
            val systemBars = windowInsets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
            )
            val ime = windowInsets.getInsets(WindowInsetsCompat.Type.ime())
            val bottomInset = maxOf(systemBars.bottom, ime.bottom)
            view.setPadding(systemBars.left, systemBars.top, systemBars.right, bottomInset)
            WindowInsetsCompat.CONSUMED
        }
        ViewCompat.requestApplyInsets(rootContent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleEmergencyIntent(intent)
    }

    private fun handleEmergencyIntent(intent: Intent?) {
        if (intent == null) return
        val isEmergency = intent.getBooleanExtra(VulkasFirebaseMessagingService.EXTRA_EMERGENCY, false)
        if (!isEmergency) return

        // Nyalakan layar dan tampilkan di atas lock screen saat alarm darurat masuk
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true)
            setTurnScreenOn(true)
            val keyguardManager = getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager
            keyguardManager?.requestDismissKeyguard(this, null)
        } else {
            @Suppress("DEPRECATION")
            window.addFlags(
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
                    WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON or
                    WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD
            )
        }
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        // Kirim sinyal langsung ke WebView agar overlay alarm merah VULKAS langsung terbuka
        val payload = JSONObject().apply {
            put("type", "emergency_alert")
            put("volcano_code", intent.getStringExtra("volcano_code") ?: "")
            put("volcano_name", intent.getStringExtra("volcano_name") ?: "")
            put("is_drill", intent.getStringExtra("is_drill") == "true")
            put("incident_ref", intent.getStringExtra("incident_ref") ?: "")
            put("url", intent.getStringExtra("url") ?: "/?alert=1")
        }

        val js = "window.dispatchEvent(new CustomEvent('vulkas:native-emergency', { detail: ${payload} }));"
        bridge?.webView?.post {
            bridge?.webView?.evaluateJavascript(js, null)
        }
    }

    private fun requestInitialPermissions() {
        val needed = mutableListOf<String>()

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED
            ) {
                needed.add(Manifest.permission.POST_NOTIFICATIONS)
            }
        }

        if (ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION)
            != PackageManager.PERMISSION_GRANTED
        ) {
            needed.add(Manifest.permission.ACCESS_FINE_LOCATION)
        }

        if (needed.isNotEmpty()) {
            ActivityCompat.requestPermissions(this, needed.toTypedArray(), REQ_PERMISSIONS)
        }
    }
}
