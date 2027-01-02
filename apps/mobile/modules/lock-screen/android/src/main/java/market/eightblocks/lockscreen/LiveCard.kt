package market.eightblocks.lockscreen

import java.security.MessageDigest
import java.time.Instant
import org.json.JSONObject

/** What stands on the card at one moment (`LiveWords` in packages/contracts/src/live.ts). */
internal class Face(private val o: JSONObject) {
  val title: String = o.optString("title")
  val here: String? = o.word("here")
  val no: String? = o.word("no")
  /** go: come by. wait: something is on its way. closed: nobody has to go there now. */
  val tone: String = o.optString("tone", "go")

  private val time: JSONObject? = o.optJSONObject("time")
  /** "3:00 pm", for the chip at the top of the screen. */
  val clock: String? = time?.let { "${it.optString("hour")} ${it.optString("half")}".trim() }

  /** "Open until 3:00 pm. At the end of the bar" */
  val line: String
    get() =
      listOfNotNull(
          time?.let { "${it.optString("label")} $clock" },
          o.word("line"),
          o.word("name")?.let { "Name: $it" },
        )
        .joinToString(". ")
}

/** One order on the lock screen, as our server has written it (`LiveCard`). */
internal class LiveCard(val text: String) {
  private val o = JSONObject(text)
  val place: String = o.getString("place")
  val key: String = o.getString("key")
  /** The page of the order, as on the website. */
  val opens: String = o.getString("opens")
  /** From this moment on the other face counts, also without a signal. */
  val turns: Long? = o.word("turns")?.let { Instant.parse(it).toEpochMilli() }
  private val now = Face(o.getJSONObject("now"))
  private val next = o.optJSONObject("next")?.let(::Face)

  fun faceAt(at: Long): Face = if (turns != null && at >= turns) next ?: now else now

  /** Nobody has heard the tap. That is no reason to stand there and wait. */
  fun withoutSignal(): LiveCard {
    val said = JSONObject(text)
    said
      .getJSONObject("now")
      .put("title", "Say your name")
      .put("line", "Your phone has no signal here")
      .put("here", JSONObject.NULL)
      .put("no", JSONObject.NULL)
    return LiveCard(said.toString())
  }

  /** Under this name our server finds the notice again (`place` in packages/adapters/src/services/push.ts). */
  val tag: String
    get() = tagOf(place)

  companion object {
    fun tagOf(place: String): String =
      MessageDigest.getInstance("SHA-256").digest(place.toByteArray()).joinToString("") { "%02x".format(it) }
  }
}

private fun JSONObject.word(name: String): String? = if (isNull(name)) null else optString(name).ifEmpty { null }
