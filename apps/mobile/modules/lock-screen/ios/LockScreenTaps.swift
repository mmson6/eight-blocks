import CoreSpotlight
import ExpoModulesCore
import UIKit

/// A button on the lock screen wakes the app without showing it, and nothing of our own in TypeScript may run by then. So the tap is answered
/// here. The button says what it means in its name: "here:<key>" or "not_today:<key>" (src/live/pickup-live.ios.tsx).
public class LockScreenTaps: ExpoAppDelegateSubscriber {
  /// The name that expo-widgets gives to its message (WidgetsModule.swift).
  private static let tapped = Notification.Name("onExpoWidgetsUserInteraction")

  public func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    NotificationCenter.default.addObserver(forName: Self.tapped, object: nil, queue: .main) { message in
      guard
        let event = message.userInfo?["eventData"] as? [String: Any],
        let target = event["target"] as? String,
        let colon = target.firstIndex(of: ":")
      else {
        return
      }
      let what = String(target[..<colon])
      let key = String(target[target.index(after: colon)...])
      guard what == "here" || what == "not_today" else {
        return
      }
      Self.answer(what: what, key: key)
    }
    LiveOrders.watchAll()
    return true
  }

  /// Somebody pressed one of our lines in the search of the phone. Its name is the address of a page (PhoneSearch.swift).
  public func application(
    _ application: UIApplication,
    continue userActivity: NSUserActivity,
    restorationHandler: @escaping ([UIUserActivityRestoring]?) -> Void
  ) -> Bool {
    guard
      userActivity.activityType == CSSearchableItemActionType,
      let opens = userActivity.userInfo?[CSSearchableItemActivityIdentifier] as? String,
      let page = URL(string: opens)
    else {
      return false
    }
    application.open(page)
    return true
  }

  /// The phone would put the app back to sleep at once. This holds it for the few seconds until our server has answered.
  private static func answer(what: String, key: String) {
    let work = UIApplication.shared.beginBackgroundTask(withName: "tap on the lock screen")
    Task {
      await LiveOrders.tap(what: what, key: key)
      await MainActor.run {
        UIApplication.shared.endBackgroundTask(work)
      }
    }
  }
}
