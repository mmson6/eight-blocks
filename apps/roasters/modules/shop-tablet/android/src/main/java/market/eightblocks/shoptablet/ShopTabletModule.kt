package market.eightblocks.shoptablet

import android.content.Context
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.os.BatteryManager
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * How the tablet of a shop is. Somebody presses "I am here" outside, and a ring that nobody hears helps nobody: so it says when its battery is
 * low, when it is too quiet, and when its sound comes out of a speaker for music.
 */
class ShopTabletModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("ShopTablet")

    AsyncFunction("howItIs") {
      val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      val battery = context.getSystemService(Context.BATTERY_SERVICE) as BatteryManager
      val audio = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
      val percent = battery.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY)
      val loudest = audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC).coerceAtLeast(1)
      mapOf(
        "battery" to percent.takeIf { it in 0..100 },
        "isCharging" to battery.isCharging,
        // Our ring is a sound of the app, so it is as loud as music.
        "volume" to audio.getStreamVolume(AudioManager.STREAM_MUSIC).toDouble() / loudest,
        "goesTo" to otherSpeaker(audio),
      )
    }
  }

  /** What plays music instead of the tablet: "JBL Flip 6". null: its own speaker. */
  private fun otherSpeaker(audio: AudioManager): String? =
    audio.getDevices(AudioManager.GET_DEVICES_OUTPUTS)
      .firstOrNull { it.type in ELSEWHERE }
      ?.productName
      ?.toString()

  private companion object {
    val ELSEWHERE = setOf(
      AudioDeviceInfo.TYPE_BLUETOOTH_A2DP,
      AudioDeviceInfo.TYPE_BLE_SPEAKER,
      AudioDeviceInfo.TYPE_BLE_HEADSET,
      AudioDeviceInfo.TYPE_WIRED_HEADPHONES,
      AudioDeviceInfo.TYPE_WIRED_HEADSET,
      AudioDeviceInfo.TYPE_USB_HEADSET,
      AudioDeviceInfo.TYPE_USB_DEVICE,
      AudioDeviceInfo.TYPE_HDMI,
    )
  }
}
