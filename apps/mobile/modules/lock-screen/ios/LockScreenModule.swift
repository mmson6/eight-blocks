import ExpoModulesCore

public class LockScreenModule: Module {
  public func definition() -> ModuleDefinition {
    Name("LockScreen")

    Function("setUp") { (site: String, app: String, userAgent: String, scheme: String) in
      LiveOrders.setUp(site: site, app: app, userAgent: userAgent, scheme: scheme)
      Task { @MainActor in
        OurPages.isAwake = true
      }
    }

    Function("setPhone") { (token: String?) in
      LiveOrders.setPhone(token)
    }

    Function("liveToken") { () -> String? in
      LiveOrders.liveToken()
    }

    /// `turns`: milliseconds, as in JavaScript. From then on the other face of the card counts.
    AsyncFunction("show") { (place: String, card: String, opens: String, turns: Double?) in
      try await LiveOrders.show(
        place: place,
        card: card,
        opens: opens,
        turns: turns.map { Date(timeIntervalSince1970: $0 / 1000) }
      )
    }

    AsyncFunction("keepOnly") { (places: [String]) in
      await LiveOrders.keepOnly(places)
    }

    /// Everything that the search of the phone may find, and nothing else of ours.
    Function("find") { (all: [[String: String]]) in
      PhoneSearch.show(
        all.map { found in
          PhoneSearch.Found(
            opens: found["opens"] ?? "",
            title: found["title"] ?? "",
            text: found["text"] ?? "",
            picture: found["picture"].flatMap { URL(string: $0) }
          )
        }
      )
    }

    /// What Siri answers to "Is my coffee ready?", each sentence with the moment from which it is true (siri/Siri.swift).
    Function("setSayings") { (sayings: String) in
      UserDefaults.standard.set(sayings, forKey: "siri_sayings")
    }

    AsyncFunction("hasWidget") { () async -> Bool in
      await PhoneSearch.hasWidget()
    }

    // An iPhone brings what comes later by itself.
    Function("wakeWidgets") { (_: [Double]) in }
  }
}
