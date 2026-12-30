import AppIntents
import Foundation
internal import ShopTablet

// "What do I roast today in Eight Blocks?", with hands full of beans (roasters 9.7). Apple reads these out of the app itself, so they stand here
// and not in modules/. The app writes in advance what is true from which moment on (src/out/sayings.ts), and nothing is asked over the line. The
// same four are in the Shortcuts of the phone. From there somebody puts them on the Action button or into the Control Center.

private struct Sayings: Decodable {
  struct Saying: Decodable {
    let now: String
    let later: String
  }
  struct One: Decodable {
    let from: Double
    let says: Saying
  }
  let at: Double
  let roast: [One]
  let waits: [One]
  private static let aQuarterOfAnHour = 900.0

  static func say(_ about: KeyPath<Sayings, [One]>) -> IntentDialog {
    let now = Date().timeIntervalSince1970
    guard
      let kept = UserDefaults.standard.string(forKey: "siri_sayings"),
      let all = try? JSONDecoder().decode(Sayings.self, from: Data(kept.utf8)),
      let one = all[keyPath: about].last(where: { $0.from / 1000 <= now })
    else { return IntentDialog("Please open the app once.") }
    let isFresh = now - all.at / 1000 < aQuarterOfAnHour
    return IntentDialog(stringLiteral: isFresh ? one.says.now : one.says.later)
  }
}

struct WhatDoIRoast: AppIntent {
  static let title: LocalizedStringResource = "What do I roast today?"
  static let description = IntentDescription("Says how much green coffee today’s roast needs, and where to begin.")

  func perform() async throws -> some IntentResult & ProvidesDialog {
    .result(dialog: Sayings.say(\.roast))
  }
}

struct WhoIsWaiting: AppIntent {
  static let title: LocalizedStringResource = "Who is waiting?"
  static let description = IntentDescription("Says how many people have a bag on the shelf, and who.")
  /// First names of customers are not for whoever finds a locked phone.
  static let authenticationPolicy: IntentAuthenticationPolicy = .requiresAuthentication

  func perform() async throws -> some IntentResult & ProvidesDialog {
    .result(dialog: Sayings.say(\.waits))
  }
}

/// People hear about it, so somebody looks at it once before it counts: it opens the page that asks.
struct AllRoasted: AppIntent {
  static let title: LocalizedStringResource = "All roasted"
  static let description = IntentDescription("Opens the page that tells everybody their coffee is roasted.")
  static let openAppWhenRun = true

  @MainActor
  func perform() async throws -> some IntentResult {
    TeamPages.open("/all-roasted")
    return .result()
  }
}

struct SoldOut: AppIntent {
  static let title: LocalizedStringResource = "A coffee is sold out"
  static let description = IntentDescription("Asks which one, and takes it off your page.")
  static let openAppWhenRun = true

  @MainActor
  func perform() async throws -> some IntentResult {
    TeamPages.open("/sold-out")
    return .result()
  }
}

struct TeamShortcuts: AppShortcutsProvider {
  static let shortcutTileColor: ShortcutTileColor = .blue

  static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: WhatDoIRoast(),
      phrases: ["What do I roast today in \(.applicationName)", "Today's roast in \(.applicationName)"],
      shortTitle: "What do I roast?",
      systemImageName: "flame"
    )
    AppShortcut(
      intent: WhoIsWaiting(),
      phrases: ["Who is waiting in \(.applicationName)", "What is on the shelf in \(.applicationName)"],
      shortTitle: "Who is waiting?",
      systemImageName: "person.2"
    )
    AppShortcut(
      intent: AllRoasted(),
      phrases: ["All roasted in \(.applicationName)", "Everything is roasted in \(.applicationName)"],
      shortTitle: "All roasted",
      systemImageName: "checkmark"
    )
    AppShortcut(
      intent: SoldOut(),
      phrases: ["A coffee is sold out in \(.applicationName)", "Sold out in \(.applicationName)"],
      shortTitle: "Sold out",
      systemImageName: "tag"
    )
  }
}
