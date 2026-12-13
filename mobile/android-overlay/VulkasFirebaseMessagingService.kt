package id.web.vulkas.app

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.BitmapFactory
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.os.Build
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import com.capacitorjs.plugins.pushnotifications.MessagingService
import com.google.firebase.messaging.RemoteMessage

/**
 * Menerima pesan FCM data-only berprioritas tinggi dari backend VULKAS.
 * Tetap mewarisi MessagingService milik Capacitor agar listener JS (@capacitor/push-notifications)
 * untuk registrasi token & foreground event tetap bekerja normal.
 */
class VulkasFirebaseMessagingService : MessagingService() {
    companion object {
        const val CHANNEL_ID = "vulkas_emergency_alarm"
        const val CHANNEL_NAME = "Peringatan Darurat VULKAS"
        const val EXTRA_EMERGENCY = "vulkas_emergency"
        private const val ALARM_NOTIFICATION_ID = 9411

        fun ensureEmergencyChannel(context: Context) {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
            val manager =
                context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            if (manager.getNotificationChannel(CHANNEL_ID) != null) return

            val alarmSound =
                RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
                    ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
            val audioAttrs = AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_ALARM)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build()

            val channel = NotificationChannel(
                CHANNEL_ID,
                CHANNEL_NAME,
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = "Alarm darurat gunung api Level IV dan simulasi latihan evakuasi VULKAS."
                enableVibration(true)
                vibrationPattern = longArrayOf(0, 500, 200, 500, 200, 1000)
                lockscreenVisibility = Notification.VISIBILITY_PUBLIC
                setBypassDnd(true)
                setSound(alarmSound, audioAttrs)
            }
            manager.createNotificationChannel(channel)
        }
    }

    override fun onMessageReceived(remoteMessage: RemoteMessage) {
        // Teruskan ke Capacitor agar event JS tetap aktif saat aplikasi di foreground
        super.onMessageReceived(remoteMessage)

        val data = remoteMessage.data
        if (data["type"] != "emergency_alert") return

        ensureEmergencyChannel(applicationContext)
        wakeScreenBriefly()

        val title = data["title"]
            ?: remoteMessage.notification?.title
            ?: "Peringatan Darurat VULKAS"
        val body = data["body"]
            ?: remoteMessage.notification?.body
            ?: "Ketuk untuk membuka Radar Evakuasi VULKAS dan laporkan kondisi Anda."

        val launchIntent = Intent(applicationContext, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or
                Intent.FLAG_ACTIVITY_CLEAR_TOP or
                Intent.FLAG_ACTIVITY_SINGLE_TOP
            putExtra(EXTRA_EMERGENCY, true)
            putExtra("volcano_code", data["volcano_code"] ?: "")
            putExtra("volcano_name", data["volcano_name"] ?: "")
            putExtra("is_drill", data["is_drill"] ?: "false")
            putExtra("incident_ref", data["incident_ref"] ?: "")
            putExtra("url", data["url"] ?: "/?alert=1")
        }

        val pendingFlags = PendingIntent.FLAG_UPDATE_CURRENT or
            (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) PendingIntent.FLAG_IMMUTABLE else 0)
        val fullScreenPendingIntent = PendingIntent.getActivity(
            applicationContext,
            ALARM_NOTIFICATION_ID,
            launchIntent,
            pendingFlags
        )

        val alarmSound =
            RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
                ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)

        val largeIcon = BitmapFactory.decodeResource(resources, R.mipmap.ic_launcher_round)

        val notification = NotificationCompat.Builder(applicationContext, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_vulkas)
            .setColor(0xFFE8551E.toInt())
            .setLargeIcon(largeIcon)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setAutoCancel(true)
            .setVibrate(longArrayOf(0, 500, 200, 500, 200, 1000))
            .setSound(alarmSound)
            .setContentIntent(fullScreenPendingIntent)
            .setFullScreenIntent(fullScreenPendingIntent, true)
            .build()

        val manager =
            getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        manager.notify(ALARM_NOTIFICATION_ID, notification)
    }

    private fun wakeScreenBriefly() {
        try {
            val powerManager = getSystemService(Context.POWER_SERVICE) as? PowerManager ?: return
            @Suppress("DEPRECATION")
            val wakeLock = powerManager.newWakeLock(
                PowerManager.SCREEN_BRIGHT_WAKE_LOCK or
                    PowerManager.ACQUIRE_CAUSES_WAKEUP or
                    PowerManager.ON_AFTER_RELEASE,
                "vulkas:emergency_alarm_wakelock"
            )
            wakeLock.acquire(5_000L)
        } catch (_: Throwable) {
            // Aman diabaikan bila perangkat membatasi wake lock
        }
    }
}
