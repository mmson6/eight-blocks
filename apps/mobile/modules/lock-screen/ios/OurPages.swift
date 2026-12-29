import UIKit

/// The way from another place of the phone to a page of ours: from its search, from Siri. Also while the app is only just starting.
public enum OurPages {
  /// Our pages listen (`setUp`). Before that, an address that somebody opens is the one with which the app begins.
  @MainActor static var isAwake = false

  /// `page`: as on the website, "/orders/EB-1042", or one that only the app has, like "/brew" (src/from-outside.ts).
  @MainActor
  public static func open(_ page: String) {
    guard
      let calls = UserDefaults.standard.dictionary(forKey: LiveOrders.calls),
      let scheme = calls["scheme"] as? String,
      let address = URL(string: "\(scheme)://open\(page)")
    else {
      return
    }
    open(address)
  }

  @MainActor
  static func open(_ address: URL) {
    let phone = UIApplication.shared
    if isAwake {
      phone.open(address)
    } else {
      _ = phone.delegate?.application?(phone, open: address, options: [:])
    }
  }
}
