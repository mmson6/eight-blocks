import CoreSpotlight
import WidgetKit

/// What the search of the phone finds of ours: the coffees at home and the orders (App 9.13). It stays on the phone.
enum PhoneSearch {
  struct Found {
    let opens: String
    let title: String
    let text: String
    let picture: URL?
  }

  static func show(_ all: [Found]) {
    let index = CSSearchableIndex.default()
    let items = all.map { found -> CSSearchableItem in
      let about = CSSearchableItemAttributeSet(contentType: .content)
      about.title = found.title
      about.contentDescription = found.text
      about.thumbnailURL = found.picture
      return CSSearchableItem(uniqueIdentifier: found.opens, domainIdentifier: "ours", attributeSet: about)
    }
    index.deleteAllSearchableItems { _ in
      if !items.isEmpty {
        index.indexSearchableItems(items)
      }
    }
  }

  /// One of our widgets stands on a screen of this phone. Only then our server wakes the app for it.
  static func hasWidget() async -> Bool {
    await withCheckedContinuation { done in
      WidgetCenter.shared.getCurrentConfigurations { found in
        done.resume(returning: !((try? found.get()) ?? []).isEmpty)
      }
    }
  }
}
