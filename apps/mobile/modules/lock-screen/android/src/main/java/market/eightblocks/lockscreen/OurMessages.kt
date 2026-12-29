package market.eightblocks.lockscreen

import androidx.core.app.NotificationManagerCompat
import com.google.firebase.messaging.RemoteMessage
import expo.modules.notifications.service.ExpoFirebaseMessagingService

/**
 * What our server sends to an Android phone (`makeGoogleSender` in packages/adapters/src/services/push.ts). Orders for the lock screen are
 * drawn here, also while the app is closed. Everything else is a notice, and expo-notifications draws it.
 */
class OurMessages : ExpoFirebaseMessagingService() {
  override fun onMessageReceived(remoteMessage: RemoteMessage) {
    val data = remoteMessage.data
    val card = data["live"]
    val over = data["liveOver"]
    if (card != null) {
      runCatching { LiveOrders.show(this, LiveCard(card)) }
      return
    }
    if (over != null) {
      LiveOrders.over(this, over)
      return
    }
    // Somebody else was faster, and the notice is about nothing any more. The other package gives each one this number.
    data["takeAway"]?.let { NotificationManagerCompat.from(this).cancel(it, 0) }
    super.onMessageReceived(remoteMessage)
  }
}
