import AVFAudio
import ExpoModulesCore
import UIKit

/// How the tablet of a shop is. Somebody presses "I am here" outside, and a ring that nobody hears helps nobody: so it says when its battery
/// is low, when it is too quiet, and when its sound comes out of a speaker for music.
public class ShopTabletModule: Module {
  public func definition() -> ModuleDefinition {
    Name("ShopTablet")

    AsyncFunction("howItIs") { () -> [String: Any] in
      let device = UIDevice.current
      device.isBatteryMonitoringEnabled = true
      let sound = AVAudioSession.sharedInstance()
      var says: [String: Any] = ["volume": Double(sound.outputVolume)]
      // A simulated one has no battery.
      if device.batteryState != .unknown && device.batteryLevel >= 0 {
        says["battery"] = Int((device.batteryLevel * 100).rounded())
        says["isCharging"] = device.batteryState != .unplugged
      }
      if let speaker = sound.currentRoute.outputs.first, !itsOwn.contains(speaker.portType) {
        says["goesTo"] = speaker.portName
      }
      return says
    }
    .runOnQueue(.main)
  }

  private let itsOwn: Set<AVAudioSession.Port> = [.builtInSpeaker, .builtInReceiver]
}
