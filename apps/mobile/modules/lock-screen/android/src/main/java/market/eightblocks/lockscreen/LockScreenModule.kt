package market.eightblocks.lockscreen

import android.content.Context
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class LockScreenModule : Module() {
  private val context: Context
    get() = appContext.reactContext?.applicationContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("LockScreen")

    Function("setUp") { site: String, app: String, userAgent: String, _: String ->
      LiveOrders.setUp(context, site, app, userAgent)
    }

    // Only an iPhone gives each card an address of its own.
    Function("setPhone") { _: String? -> }
    Function("liveToken") { null as String? }

    // The place, the page and the moment stand in the card. An iPhone wants them beside it.
    AsyncFunction("show") { _: String, card: String, _: String, _: Double? ->
      LiveOrders.show(context, LiveCard(card))
    }

    AsyncFunction("keepOnly") { places: List<String> ->
      LiveOrders.keepOnly(context, places)
    }

    // The search of an Android phone finds only the lines of the menu behind our icon, and it has no Siri.
    Function("find") { _: List<Map<String, String>> -> }
    Function("setSayings") { _: String -> }

    AsyncFunction("hasWidget") { -> Widgets.isThere(context) }

    // Milliseconds, as in JavaScript.
    Function("wakeWidgets") { moments: List<Double> ->
      Widgets.wakeAt(context, moments.map { it.toLong() })
    }
  }
}
