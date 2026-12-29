import AppIntents
import Foundation
import UIKit

// "Is my coffee ready in Eight Blocks?" and "Start brewing with Eight Blocks" (App 9.11). Apple reads these out of the app itself, so they
// stand here and not in modules/. The app writes in advance what is true from which moment on (src/out/sayings.ts), and nothing is asked over
// the line. The same two are in the Shortcuts of the phone. From there somebody puts them on the Action button or into the Control Center.

struct IsMyCoffeeReady: AppIntent {
  static let title: LocalizedStringResource = "Is my coffee ready?"
  static let description = IntentDescription("Says when you can pick up your next order.")

  func perform() async throws -> some IntentResult & ProvidesDialog {
    .result(dialog: IntentDialog(stringLiteral: Self.says(at: Date())))
  }

  private struct Saying: Decodable {
    let from: Double
    let says: String
  }

  private static func says(at now: Date) -> String {
    let kept = UserDefaults.standard.string(forKey: "siri_sayings")?.data(using: .utf8)
    let all = kept.flatMap { try? JSONDecoder().decode([Saying].self, from: $0) } ?? []
    return all.last { $0.from / 1000 <= now.timeIntervalSince1970 }?.says ?? "Please open the app once."
  }
}

struct StartBrewing: AppIntent {
  static let title: LocalizedStringResource = "Start brewing"
  static let description = IntentDescription("Opens the timer for the coffee you have at home.")
  static let openAppWhenRun = true

  @MainActor
  func perform() async throws -> some IntentResult {
    let types = Bundle.main.object(forInfoDictionaryKey: "CFBundleURLTypes") as? [[String: Any]]
    let schemes = types?.compactMap { $0["CFBundleURLSchemes"] as? [String] }.flatMap { $0 } ?? []
    if let scheme = schemes.first(where: { $0.hasPrefix("eightblocks") }), let page = URL(string: "\(scheme)://open/brew") {
      await UIApplication.shared.open(page)
    }
    return .result()
  }
}

struct OurShortcuts: AppShortcutsProvider {
  static let shortcutTileColor: ShortcutTileColor = .blue

  static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: IsMyCoffeeReady(),
      phrases: [
        "Is my coffee ready in \(.applicationName)",
        "Is my \(.applicationName) order ready",
        "When can I pick up my coffee in \(.applicationName)",
      ],
      shortTitle: "Is my coffee ready?",
      systemImageName: "cup.and.saucer"
    )
    AppShortcut(
      intent: StartBrewing(),
      phrases: ["Start brewing with \(.applicationName)", "Brew coffee with \(.applicationName)"],
      shortTitle: "Start brewing",
      systemImageName: "timer"
    )
  }
}
