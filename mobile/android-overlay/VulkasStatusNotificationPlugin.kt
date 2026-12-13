package id.web.vulkas.app

import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/**
 * Plugin lokal Capacitor untuk menjaga notifikasi status darurat tetap tampil (ongoing)
 * ketika warga berstatus `need_help` atau `evacuating`, lalu menghapusnya otomatis saat
 * keluar zona atau berubah menjadi `safe`.
 */
@CapacitorPlugin(name = "VulkasStatusNotification")
class VulkasStatusNotificationPlugin : Plugin() {
    @PluginMethod
    fun syncActiveStatus(call: PluginCall) {
        val active = call.getBoolean("active", false) ?: false
        val status = call.getString("status", "") ?: ""
        val volcanoName = call.getString("volcanoName", "") ?: ""
        val isDrill = call.getBoolean("isDrill", false) ?: false

        if (active && (status == "need_help" || status == "evacuating")) {
            VulkasFirebaseMessagingService.showActiveStatusNotification(
                context,
                status,
                volcanoName,
                isDrill
            )
        } else {
            VulkasFirebaseMessagingService.clearAllEmergencyNotifications(context)
        }
        call.resolve()
    }
}
