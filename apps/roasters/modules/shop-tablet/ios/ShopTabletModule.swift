import AVFAudio
import ExpoModulesCore
import GameController
import UIKit
import WidgetKit

/// How the tablet of a shop is. Somebody presses "I am here" outside, and a ring that nobody hears helps nobody: so it says when its battery
/// is low, when it is too quiet, and when its sound comes out of a speaker for music. And what the app leaves outside when it is closed.
public class ShopTabletModule: Module {
  public func definition() -> ModuleDefinition {
    Name("ShopTablet")

    AsyncFunction("howItIs") { () -> [String: Any] in
      let device = UIDevice.current
      device.isBatteryMonitoringEnabled = true
      let sound = AVAudioSession.sharedInstance()
      var says: [String: Any] = [
        "volume": Double(sound.outputVolume),
        "hasKeyboard": GCKeyboard.coalesced != nil,
      ]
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

    AsyncFunction("hasWidget") { () async -> Bool in
      await withCheckedContinuation { done in
        WidgetCenter.shared.getCurrentConfigurations { found in
          done.resume(returning: !((try? found.get()) ?? []).isEmpty)
        }
      }
    }

    /// Our pages listen from now on. `scheme`: how a page of ours is opened.
    Function("setUp") { (scheme: String) in
      UserDefaults.standard.set(scheme, forKey: "siri_scheme")
      Task { @MainActor in
        TeamPages.isAwake = true
      }
    }

    Function("setSayings") { (sayings: String) in
      UserDefaults.standard.set(sayings, forKey: "siri_sayings")
    }

    Function("sendLater") { (calls: String) in
      Later.send(calls)
    }

    // An iPhone brings what comes later by itself.
    Function("wakeWidgets") { (_: [Double]) in }
  }

  private let itsOwn: Set<AVAudioSession.Port> = [.builtInSpeaker, .builtInReceiver]
}
