package id.web.vulkas.app

import android.Manifest
import android.app.Activity
import android.app.KeyguardManager
import android.content.Context
import android.content.Intent
import android.content.IntentSender
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.view.WindowManager
import androidx.activity.result.ActivityResultLauncher
import androidx.activity.result.IntentSenderRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import com.getcapacitor.BridgeActivity
import org.json.JSONObject

class MainActivity : BridgeActivity() {
    companion object {
        private const val REQ_PERMISSIONS = 2026
    }

    private var pendingGpsCallback: ((Boolean) -> Unit)? = null
    private lateinit var gpsResolutionLauncher: ActivityResultLauncher<IntentSenderRequest>

    override fun onCreate(savedInstanceState: Bundle?) {
        registerPlugin(VulkasLocationPlugin::class.java)
        gpsResolutionLauncher = registerForActivityResult(
            ActivityResultContracts.StartIntentSenderForResult()
        ) { result ->
            val turnedOn = result.resultCode == Activity.RESULT_OK
            val cb = pendingGpsCallback
            pendingGpsCallback = null
            cb?.invoke(turnedOn)
        }

        super.onCreate(savedInstanceState)

        // Pastikan channel alarm prioritas tinggi sudah terdaftar sejak aplikasi dibuka pertama kali
        VulkasFirebaseMessagingService.ensureEmergencyChannel(this)

        handleEmergencyIntent(intent)
        requestInitialPermissions()
    }

    fun launchGpsResolution(intentSender: IntentSender, onResult: (Boolean) -> Unit) {
        pendingGpsCallback?.invoke(false)
        pendingGpsCallback = onResult
        try {
            val req = IntentSenderRequest.Builder(intentSender).build()
            gpsResolutionLauncher.launch(req)
        } catch (_: Throwable) {
            pendingGpsCallback = null
            onResult(false)
        }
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
