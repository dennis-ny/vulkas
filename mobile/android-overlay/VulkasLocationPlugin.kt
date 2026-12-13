package id.web.vulkas.app

import android.content.Intent
import android.provider.Settings
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.google.android.gms.common.api.ResolvableApiException
import com.google.android.gms.location.LocationRequest
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.LocationSettingsRequest
import com.google.android.gms.location.Priority

/**
 * Plugin native ringan untuk memunculkan dialog sistem Android
 * "Aktifkan lokasi perangkat [Oke]" saat sakelar GPS/Lokasi sedang mati.
 */
@CapacitorPlugin(name = "VulkasLocation")
class VulkasLocationPlugin : Plugin() {
    @PluginMethod
    fun ensureLocationEnabled(call: PluginCall) {
        val currentActivity = activity
        if (currentActivity == null) {
            val ret = JSObject().put("enabled", false)
            call.resolve(ret)
            return
        }

        val locationRequest = LocationRequest.Builder(
            Priority.PRIORITY_HIGH_ACCURACY,
            10_000L
        ).build()

        val settingsRequest = LocationSettingsRequest.Builder()
            .addLocationRequest(locationRequest)
            .setAlwaysShow(true)
            .build()

        val client = LocationServices.getSettingsClient(currentActivity)
        client.checkLocationSettings(settingsRequest)
            .addOnSuccessListener {
                val ret = JSObject().put("enabled", true)
                call.resolve(ret)
            }
            .addOnFailureListener { exception ->
                if (exception is ResolvableApiException) {
                    val mainActivity = currentActivity as? MainActivity
                    if (mainActivity != null) {
                        mainActivity.launchGpsResolution(exception.resolution.intentSender) { turnedOn ->
                            val ret = JSObject()
                                .put("enabled", turnedOn)
                                .put("cancelled", !turnedOn)
                            call.resolve(ret)
                        }
                        return@addOnFailureListener
                    }
                }

                // Fallback untuk perangkat tanpa Google Play Services: buka Pengaturan Lokasi
                try {
                    currentActivity.startActivity(Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS))
                } catch (_: Throwable) {
                    // Abaikan bila intent tidak tersedia
                }
                val ret = JSObject()
                    .put("enabled", false)
                    .put("openedSettings", true)
                call.resolve(ret)
            }
    }
}
