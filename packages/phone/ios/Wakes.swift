internal import Expo
import ExpoModulesCore
import ExpoNotifications
import React
import UIKit
import UserNotifications

/// A button under a notice can count without opening the app ("One minute"), and our server has words for the app that nobody sees. For both,
/// the phone starts the app behind the screen. Our own code is started by the first screen, though, and here is none. So this starts it, and
/// holds the app awake until the answer has reached our server.
public class Wakes: ExpoAppDelegateSubscriber, NotificationDelegate {
  /// The phone gives an app about half a minute. A little less leaves time to say that it did not work.
  private static let patience: TimeInterval = 24
  /// The answers that our code still works on, by the name that `platform/answers.ts` knows them by.
  @MainActor private static var open: [String: UIBackgroundTaskIdentifier] = [:]

  public func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    NotificationCenterManager.shared.addDelegate(self)
    return true
  }

  /// Our server woke the app. Expo hands the words over as soon as our code runs.
  public func application(
    _ application: UIApplication,
    didReceiveRemoteNotification userInfo: [AnyHashable: Any],
    fetchCompletionHandler completionHandler: @escaping (UIBackgroundFetchResult) -> Void
  ) {
    MainActor.assumeIsolated {
      Self.startOurCode()
    }
    completionHandler(.noData)
  }

  /// Somebody pressed a button under a notice. Expo tells our code which one. false: it is not taken away from Expo.
  public func didReceive(_ response: UNNotificationResponse, completionHandler: @escaping () -> Void) -> Bool {
    let button = response.actionIdentifier
    guard button != UNNotificationDefaultActionIdentifier, button != UNNotificationDismissActionIdentifier else {
      return false
    }
    let name = "\(response.notification.request.identifier):\(button)"
    let about = response.notification.request.content
    DispatchQueue.main.async {
      MainActor.assumeIsolated {
        Self.hold(name, about: about)
        Self.startOurCode()
      }
    }
    return false
  }

  @MainActor
  private static func hold(_ name: String, about: UNNotificationContent) {
    guard UIApplication.shared.applicationState != .active, open[name] == nil else {
      return
    }
    open[name] = UIApplication.shared.beginBackgroundTask(withName: "answer under a notice") {
      MainActor.assumeIsolated {
        release(name)
      }
    }
    DispatchQueue.main.asyncAfter(deadline: .now() + patience) {
      MainActor.assumeIsolated {
        guard open[name] != nil else {
          return
        }
        sayItWasLost(name, about: about)
        release(name)
      }
    }
  }

  /// Our server has the answer, or our code has said itself that it did not get there.
  @MainActor
  static func release(_ name: String) {
    guard let task = open.removeValue(forKey: name) else {
      return
    }
    UIApplication.shared.endBackgroundTask(task)
  }

  /// Without a screen nobody has started it. A screen that comes later finds it running and goes on with it.
  @MainActor
  private static func startOurCode() {
    guard
      UIApplication.shared.connectedScenes.isEmpty,
      let factory = (UIApplication.shared.delegate as? ExpoReactNativeFactoryProvider)?.reactNativeFactory
    else {
      return
    }
    factory.rootViewFactory.initializeReactHost(
      withLaunchOptions: nil,
      bundleConfiguration: factory.bundleConfiguration,
      devMenuConfiguration: factory.devMenuConfiguration ?? RCTDevMenuConfiguration.default()
    )
  }

  /// The notice is gone from the screen, and nobody has heard the answer. Whoever pressed it has to know. The same words are in
  /// `platform/answers.ts`.
  @MainActor
  private static func sayItWasLost(_ name: String, about: UNNotificationContent) {
    let words = UNMutableNotificationContent()
    words.title = "Your answer did not reach us"
    words.body = "\(about.title). Open the app and press it there."
    words.userInfo = about.userInfo
    words.threadIdentifier = about.threadIdentifier
    UNUserNotificationCenter.current().add(
      UNNotificationRequest(identifier: "lost:\(name)", content: words, trigger: nil)
    )
  }
}
