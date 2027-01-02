import UIKit

/// The way from Siri to a page of ours. Also while the app is only just starting.
public enum TeamPages {
  /// Our pages listen. Before that, an address that somebody opens is the one with which the app begins.
  @MainActor static var isAwake = false

  /// `page`: a name of its own, "/roast" (src/from-outside.ts).
  @MainActor
  public static func open(_ page: String) {
    guard
      let scheme = UserDefaults.standard.string(forKey: "siri_scheme"),
      let address = URL(string: "\(scheme)://open\(page)")
    else {
      return
    }
    let phone = UIApplication.shared
    if isAwake {
      phone.open(address)
    } else {
      _ = phone.delegate?.application?(phone, open: address, options: [:])
    }
  }
}
