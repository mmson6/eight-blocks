package market.eightblocks.lockscreen

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import kotlin.concurrent.thread

/** A button on the lock screen, the moment at which a shop closes, and a phone that starts again. The app may be closed for all of them. */
class LiveTaps : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val ours = context.applicationContext
    val tag = intent.getStringExtra(TAG)
    when (val what = intent.action) {
      Intent.ACTION_BOOT_COMPLETED,
      Intent.ACTION_MY_PACKAGE_REPLACED -> {
        LiveOrders.drawAll(ours)
        Widgets.draw(ours)
      }
      WIDGETS -> Widgets.draw(ours)
      TURNS -> tag?.let { LiveOrders.turn(ours, it) }
      HERE,
      NOT_TODAY -> {
        if (tag == null) return
        val work = goAsync()
        thread {
          try {
            LiveOrders.tap(ours, tag, what)
          } finally {
            work.finish()
          }
        }
      }
    }
  }

  internal companion object {
    const val TAG = "tag"
    /** What our server calls it, too. */
    const val HERE = "here"
    const val NOT_TODAY = "not_today"
    const val TURNS = "turns"
    const val WIDGETS = "widgets"
  }
}
