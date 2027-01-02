import ActivityKit
import Foundation
import UIKit

/// The same shape as in the package that draws the card (expo-widgets, WidgetLiveActivity.swift). ActivityKit knows the two by this name, and
/// our server writes it, too (packages/adapters/src/services/push.ts).
struct LiveActivityAttributes: ActivityAttributes {
  var url: String?

  struct ContentState: Codable, Hashable {
    var name: String
    var props: String?
  }
}

typealias Card = Activity<LiveActivityAttributes>

/// The cards of our orders on the lock screen. What stands on one is a text from our server (`LiveCard` in packages/contracts/src/live.ts).
/// This part reads only its place, its key and its two faces out of it.
enum LiveOrders {
  static let layout = "PickupLive"
  static let calls = "lock_screen_calls"
  private static let kept = UserDefaults.standard
  private static let watched = Watched()

  // ---- What the app tells us each time it opens ----

  static func setUp(site: String, app: String, userAgent: String, scheme: String) {
    kept.set(["site": site, "x-app": app, "user-agent": userAgent, "scheme": scheme], forKey: calls)
  }

  /// The address of this phone at Apple, so that our server knows which phone a card is on.
  static func setPhone(_ token: String?) {
    kept.set(token, forKey: "lock_screen_phone")
  }

  // ---- The cards ----

  static var all: [Card] {
    Card.activities.filter { $0.activityState == .active || $0.activityState == .stale }
  }

  static func show(place: String, card: String, opens: String, turns: Date?) async throws {
    let content = ActivityContent(state: stateOf(card), staleDate: turns)
    if let there = all.first(where: { placeOf($0) == place }) {
      if there.content.state.props != card {
        await there.update(content)
      }
      return
    }
    guard ActivityAuthorizationInfo().areActivitiesEnabled else {
      return
    }
    let begun = try begin(content, opens: opens)
    watch(begun)
  }

  /// With a free Apple account the app may not have an address for its cards. Then the card changes only while the app is open.
  private static func begin(_ content: ActivityContent<LiveActivityAttributes.ContentState>, opens: String) throws
    -> Card
  {
    let attributes = LiveActivityAttributes(url: opens)
    do {
      return try Card.request(attributes: attributes, content: content, pushType: .token)
    } catch {
      return try Card.request(attributes: attributes, content: content, pushType: nil)
    }
  }

  static func keepOnly(_ places: [String]) async {
    for card in all where !places.contains(placeOf(card) ?? "") {
      await card.end(nil, dismissalPolicy: .immediate)
    }
  }

  private static func stateOf(_ card: String) -> LiveActivityAttributes.ContentState {
    LiveActivityAttributes.ContentState(name: layout, props: card)
  }

  private static func read(_ card: Card) -> [String: Any]? {
    guard let text = card.content.state.props?.data(using: .utf8) else {
      return nil
    }
    return (try? JSONSerialization.jsonObject(with: text)) as? [String: Any]
  }

  private static func placeOf(_ card: Card) -> String? {
    read(card)?["place"] as? String
  }

  // ---- Addresses ----

  /// With it our server begins a card while the app is closed.
  static func liveToken() -> String? {
    Card.pushToStartToken.map(hex)
  }

  /// Every card has an address of its own, also one that our server has begun. The phone wakes the app to tell it.
  static func watchAll() {
    for card in all {
      watch(card)
    }
    Task {
      for await card in Card.activityUpdates {
        watch(card)
      }
    }
  }

  private static func watch(_ card: Card) {
    Task {
      guard await watched.isNew(card.id) else {
        return
      }
      for await token in card.pushTokenUpdates {
        guard let key = read(card)?["key"] as? String else {
          continue
        }
        let phone: Any = kept.string(forKey: "lock_screen_phone") ?? NSNull()
        _ = await ask("PUT", "/v1/shop/lock-screen/address", ["key": key, "phone": phone, "token": hex(token)])
      }
    }
  }

  private static func hex(_ data: Data) -> String {
    data.map { String(format: "%02x", $0) }.joined()
  }

  // ---- A tap, maybe on a locked phone, and while the app is closed ----

  static func tap(what: String, key: String) async {
    let card = all.first { read($0)?["key"] as? String == key }
    if what == "not_today" {
      await card?.end(nil, dismissalPolicy: .immediate)
    }
    let answer = await ask("POST", "/v1/shop/lock-screen/taps", ["key": key, "what": what])
    guard let card, what == "here" else {
      return
    }
    guard let answer else {
      await sayName(card)
      return
    }
    guard let next = answer["card"] as? [String: Any], let text = textOf(next) else {
      return
    }
    let turns = (next["turns"] as? String).flatMap(moment)
    await card.update(ActivityContent(state: stateOf(text), staleDate: turns))
  }

  /// Nobody has heard it. That is no reason to stand there and wait.
  private static func sayName(_ card: Card) async {
    guard var said = read(card), var face = said["now"] as? [String: Any] else {
      return
    }
    face["title"] = "Say your name"
    face["line"] = "Your phone has no signal here"
    face["here"] = NSNull()
    face["no"] = NSNull()
    said["now"] = face
    guard let text = textOf(said) else {
      return
    }
    await card.update(ActivityContent(state: stateOf(text), staleDate: card.content.staleDate))
  }

  private static func textOf(_ card: [String: Any]) -> String? {
    (try? JSONSerialization.data(withJSONObject: card)).flatMap { String(data: $0, encoding: .utf8) }
  }

  private static func moment(_ text: String) -> Date? {
    let format = ISO8601DateFormatter()
    format.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    return format.date(from: text)
  }

  // ---- Our server ----

  /// nil: nobody has answered, or it was a no.
  private static func ask(_ method: String, _ path: String, _ body: [String: Any]) async -> [String: Any]? {
    guard
      let calls = kept.dictionary(forKey: Self.calls) as? [String: String],
      let url = URL(string: (calls["site"] ?? "") + path)
    else {
      return nil
    }
    var request = URLRequest(url: url, timeoutInterval: 12)
    request.httpMethod = method
    request.httpBody = try? JSONSerialization.data(withJSONObject: body)
    request.setValue("application/json", forHTTPHeaderField: "content-type")
    request.setValue(calls["x-app"], forHTTPHeaderField: "x-app")
    request.setValue(calls["user-agent"], forHTTPHeaderField: "user-agent")
    guard
      let (data, answer) = try? await URLSession.shared.data(for: request),
      let status = (answer as? HTTPURLResponse)?.statusCode, status < 300
    else {
      return nil
    }
    return (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
  }
}

/// Which cards we listen to already.
private actor Watched {
  private var ids: Set<String> = []

  func isNew(_ id: String) -> Bool {
    ids.insert(id).inserted
  }
}
