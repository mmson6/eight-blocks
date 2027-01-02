import ExpoModulesCore
import PassKit
import UIKit

/// A pickup as a card in Apple Wallet (App 5.10). Our server makes and signs the card. The phone shows it once more, and then somebody says yes.
public class WalletModule: Module {
  public func definition() -> ModuleDefinition {
    Name("Wallet")

    /// An iPad has no Wallet.
    Function("canAdd") { () -> Bool in
      PKAddPassesViewController.canAddPasses()
    }

    /// `card`: the file from our server, in letters. true: it is in the wallet now, also if it was there before.
    AsyncFunction("add") { (card: String, promise: Promise) in
      guard let file = Data(base64Encoded: card), let pass = try? PKPass(data: file) else {
        promise.reject(NoCardException())
        return
      }
      let library = PKPassLibrary()
      // It is there already, and it changes by itself. So it is only shown.
      if library.containsPass(pass) {
        if let page = pass.passURL {
          UIApplication.shared.open(page)
        }
        promise.resolve(true)
        return
      }
      guard
        let sheet = PKAddPassesViewController(pass: pass),
        let page = self.appContext?.utilities?.currentViewController()
      else {
        promise.reject(NoCardException())
        return
      }
      let ending = Ending { [weak self] in
        self?.ending = nil
        promise.resolve(library.containsPass(pass))
      }
      self.ending = ending
      sheet.delegate = ending
      page.present(sheet, animated: true)
    }
    .runOnQueue(.main)

    /// Apple wants its own button for this, and draws it in the language and the look of the phone.
    View(AddToWalletButton.self) {
      Events("onAdd")
    }
  }

  /// A sheet does not hold on to whoever listens to it.
  private var ending: Ending?
}

private final class Ending: NSObject, PKAddPassesViewControllerDelegate {
  private let isOver: () -> Void
  init(_ isOver: @escaping () -> Void) {
    self.isOver = isOver
  }
  func addPassesViewControllerDidFinish(_ controller: PKAddPassesViewController) {
    controller.dismiss(animated: true) { self.isOver() }
  }
}

public final class AddToWalletButton: ExpoView {
  let onAdd = EventDispatcher()
  private let button = PKAddPassButton(addPassButtonStyle: .black)

  public required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    button.addTarget(self, action: #selector(press), for: .touchUpInside)
    addSubview(button)
  }

  @objc private func press() {
    onAdd()
  }

  public override func layoutSubviews() {
    super.layoutSubviews()
    button.frame = bounds
  }
}

internal final class NoCardException: Exception {
  override var reason: String {
    "This is no card that the phone knows"
  }
}
