package market.eightblocks.shoptablet

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent

/**
 * A widget on Android knows what it says after midnight, but nothing draws it when that moment has come (src/out/widgets.android.tsx). So the
 * phone wakes it here. Otherwise the roast of yesterday would stand there in the morning as the one of today.
 */
internal object Widgets {
  private const val KEPT = "team_widgets"
  private const val MOMENTS = "moments"

  fun wakeAt(context: Context, moments: List<Long>) {
    prefs(context).edit().putString(MOMENTS, moments.sorted().joinToString(",")).apply()
    next(context)
  }

  fun draw(context: Context) {
    val manager = AppWidgetManager.getInstance(context)
    for (one in ours(context)) {
      val ids = manager.getAppWidgetIds(one)
      if (ids.isEmpty()) continue
      val draw = Intent(AppWidgetManager.ACTION_APPWIDGET_UPDATE).setComponent(one)
      context.sendBroadcast(draw.putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids))
    }
    next(context)
  }

  /** One of ours stands on a screen of this phone. */
  fun isThere(context: Context): Boolean {
    val manager = AppWidgetManager.getInstance(context)
    return ours(context).any { manager.getAppWidgetIds(it).isNotEmpty() }
  }

  private fun ours(context: Context): List<ComponentName> =
    AppWidgetManager.getInstance(context).getInstalledProvidersForPackage(context.packageName, null).map { it.provider }

  private fun next(context: Context) {
    val now = System.currentTimeMillis()
    val moments = prefs(context).getString(MOMENTS, "").orEmpty().split(",").mapNotNull(String::toLongOrNull)
    val at = moments.firstOrNull { it > now } ?: return
    val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    // It does not wake a phone that sleeps: nobody looks at it then.
    context
      .getSystemService(AlarmManager::class.java)
      .set(AlarmManager.RTC, at, PendingIntent.getBroadcast(context, 0, Intent(context, WidgetMoment::class.java), flags))
  }

  private fun prefs(context: Context) = context.getSharedPreferences(KEPT, Context.MODE_PRIVATE)
}

/** One of these moments has come. */
class WidgetMoment : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) = Widgets.draw(context)
}
