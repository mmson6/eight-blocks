package market.eightblocks.lockscreen

import android.Manifest
import android.annotation.SuppressLint
import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import java.net.HttpURLConnection
import java.net.URL
import org.json.JSONObject

/**
 * An order that is ready stays on the lock screen as a notice with two buttons, and with the steps as a bar. Android decides how that looks.
 * Everything that it says comes from our server, or from the app while somebody has it open.
 */
internal object LiveOrders {
  private const val CHANNEL = "on_the_lock_screen"
  private const val CARDS = "lock_screen_cards"
  private const val CALLS = "lock_screen_calls"
  private const val ID = 7
  private val BLUE = Color.parseColor("#2F6FB5")
  private val GRAY = Color.parseColor("#8A9097")
  /** Ordered, roasted, ready, picked up. It stands there from the third one on. */
  private const val STEPS = 4
  private const val IS_READY = 3

  // ---- What the app tells us each time it opens ----

  fun setUp(context: Context, site: String, app: String, userAgent: String) {
    prefs(context, CALLS).edit().putString("site", site).putString("x-app", app).putString("user-agent", userAgent).apply()
  }

  // ---- The cards ----

  fun show(context: Context, card: LiveCard) {
    prefs(context, CARDS).edit().putString(card.tag, card.text).apply()
    draw(context, card)
    val turns = card.turns ?: return
    if (turns > System.currentTimeMillis()) alarm(context, card.tag, turns)
  }

  fun over(context: Context, tag: String) {
    prefs(context, CARDS).edit().remove(tag).apply()
    NotificationManagerCompat.from(context).cancel(tag, ID)
    alarms(context).cancel(broadcast(context, LiveTaps.TURNS, tag))
  }

  fun keepOnly(context: Context, places: List<String>) {
    val stay = places.map(LiveCard::tagOf).toSet()
    for (tag in kept(context).keys) if (tag !in stay) over(context, tag)
  }

  /** The moment has come, or the phone has started again, or the app is a new one. */
  fun turn(context: Context, tag: String) {
    card(context, tag)?.let { draw(context, it) }
  }

  fun drawAll(context: Context) {
    for (tag in kept(context).keys) card(context, tag)?.let { show(context, it) }
  }

  /** On a thread of its own: it asks our server. */
  fun tap(context: Context, tag: String, what: String) {
    val card = card(context, tag) ?: return
    if (what == LiveTaps.NOT_TODAY) over(context, tag)
    val answer = ask(context, "/v1/shop/lock-screen/taps", JSONObject().put("key", card.key).put("what", what))
    if (what == LiveTaps.NOT_TODAY) return
    if (answer == null) return show(context, card.withoutSignal())
    if (answer.isNull("card")) over(context, tag) else show(context, LiveCard(answer.getJSONObject("card").toString()))
  }

  // ---- Drawing ----

  @SuppressLint("MissingPermission")
  private fun draw(context: Context, card: LiveCard) {
    if (!mayShow(context)) return
    val face = card.faceAt(System.currentTimeMillis())
    val color = if (face.tone == "closed") GRAY else BLUE
    val steps = List(STEPS) { NotificationCompat.ProgressStyle.Segment(1).setColor(color) }
    val notice =
      NotificationCompat.Builder(context, channel(context))
        .setSmallIcon(icon(context))
        .setContentTitle(face.title)
        .setContentText(face.line)
        .setColor(color)
        .setStyle(NotificationCompat.ProgressStyle().setProgressSegments(steps).setProgress(IS_READY))
        .setCategory(NotificationCompat.CATEGORY_STATUS)
        .setOngoing(true)
        // The notice "It is ready" has made a sound already, and one is enough.
        .setSilent(true)
        .setOnlyAlertOnce(true)
        .setShowWhen(false)
        .setRequestPromotedOngoing(true)
        .setContentIntent(open(context, card))
    face.clock?.let(notice::setShortCriticalText)
    face.here?.let { notice.addAction(0, it, broadcast(context, LiveTaps.HERE, card.tag)) }
    face.no?.let { notice.addAction(0, it, broadcast(context, LiveTaps.NOT_TODAY, card.tag)) }
    NotificationManagerCompat.from(context).notify(card.tag, ID, notice.build())
  }

  private fun mayShow(context: Context): Boolean =
    NotificationManagerCompat.from(context).areNotificationsEnabled() &&
      (Build.VERSION.SDK_INT < 33 ||
        ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) ==
          PackageManager.PERMISSION_GRANTED)

  /** A line of its own in the settings of the phone, so somebody can switch this off and keep the notices. */
  private fun channel(context: Context): String {
    val manager = context.getSystemService(NotificationManager::class.java)
    if (manager.getNotificationChannel(CHANNEL) == null)
      manager.createNotificationChannel(
        NotificationChannel(CHANNEL, "On the lock screen, when it is ready", NotificationManager.IMPORTANCE_DEFAULT)
      )
    return CHANNEL
  }

  /** The one that our notices have (app.config.ts, expo-notifications). */
  private fun icon(context: Context): Int {
    val about =
      context.packageManager.getApplicationInfo(context.packageName, PackageManager.GET_META_DATA).metaData
    val ours = about?.getInt("expo.modules.notifications.default_notification_icon", 0) ?: 0
    return if (ours != 0) ours else context.applicationInfo.icon
  }

  /** The order itself. A link of the website opens the app, and here only ours is asked. */
  private fun open(context: Context, card: LiveCard): PendingIntent {
    val page = Uri.parse((calls(context)["site"] ?: "") + card.opens)
    val intent = Intent(Intent.ACTION_VIEW, page).setPackage(context.packageName).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    return PendingIntent.getActivity(context, card.tag.hashCode(), intent, FLAGS)
  }

  private fun broadcast(context: Context, what: String, tag: String): PendingIntent {
    val intent = Intent(context, LiveTaps::class.java).setAction(what).putExtra(LiveTaps.TAG, tag)
    return PendingIntent.getBroadcast(context, "$what:$tag".hashCode(), intent, FLAGS)
  }

  private const val FLAGS = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE

  /** A few minutes too late does no harm, and the exact ones need a permission of their own. */
  private fun alarm(context: Context, tag: String, at: Long) =
    alarms(context).setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, broadcast(context, LiveTaps.TURNS, tag))

  private fun alarms(context: Context) = context.getSystemService(AlarmManager::class.java)

  // ---- What stays on the phone ----

  private fun prefs(context: Context, name: String) = context.getSharedPreferences(name, Context.MODE_PRIVATE)

  private fun kept(context: Context): Map<String, String> = texts(prefs(context, CARDS).all)

  private fun calls(context: Context): Map<String, String> = texts(prefs(context, CALLS).all)

  private fun texts(all: Map<String, *>): Map<String, String> =
    all.mapNotNull { (name, value) -> (value as? String)?.let { name to it } }.toMap()

  private fun card(context: Context, tag: String): LiveCard? =
    kept(context)[tag]?.let { runCatching { LiveCard(it) }.getOrNull() }

  // ---- Our server ----

  /** null: nobody has answered, or it was a no. */
  private fun ask(context: Context, path: String, body: JSONObject): JSONObject? = runCatching {
    val calls = calls(context)
    val line = URL((calls["site"] ?: "") + path).openConnection() as HttpURLConnection
    try {
      line.requestMethod = "POST"
      line.connectTimeout = PATIENCE
      line.readTimeout = PATIENCE
      line.doOutput = true
      line.setRequestProperty("content-type", "application/json")
      for (name in listOf("x-app", "user-agent")) calls[name]?.let { line.setRequestProperty(name, it) }
      line.outputStream.use { it.write(body.toString().toByteArray()) }
      if (line.responseCode < 300) JSONObject(line.inputStream.bufferedReader().readText()) else null
    } finally {
      line.disconnect()
    }
  }.getOrNull()

  /** A receiver has ten seconds in all. */
  private const val PATIENCE = 4_000
}
