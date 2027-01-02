package market.eightblocks.lockscreen

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent

/**
 * A widget on Android knows what it says in the next two weeks, but nothing draws it when a moment has come (src/out/widgets.android.tsx). So
 * the phone wakes it here: at midnight, when a shop opens, when the time to order is over.
 */
internal object Widgets {
  private const val KEPT = "lock_screen_widgets"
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
    val wake = Intent(context, LiveTaps::class.java).setAction(LiveTaps.WIDGETS)
    val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    // It does not wake a phone that sleeps: nobody looks at it then.
    context
      .getSystemService(AlarmManager::class.java)
      .set(AlarmManager.RTC, at, PendingIntent.getBroadcast(context, 0, wake, flags))
  }

  private fun prefs(context: Context) = context.getSharedPreferences(KEPT, Context.MODE_PRIVATE)
}
