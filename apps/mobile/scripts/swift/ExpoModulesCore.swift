// Only for look-at-swift.sh: as much of the real package as our own Swift uses, so that a Mac can read it in a minute, without building
// anything. Whether it fits the real one shows in the build (.github/workflows/native.yml).

@_exported import Foundation
@_exported import UIKit

public protocol AnyDefinition {}
public struct Said: AnyDefinition {
  @discardableResult
  public func runOnQueue(_ queue: DispatchQueue) -> Said { self }
}
public struct ModuleDefinition {}

@resultBuilder
public enum ModuleDefinitionBuilder {
  public static func buildBlock(_ said: any AnyDefinition...) -> ModuleDefinition { ModuleDefinition() }
}

public protocol AnyModule: AnyObject {
  @ModuleDefinitionBuilder
  func definition() -> ModuleDefinition
}
public final class AppContext {
  public struct Utilities {
    public func currentViewController() -> UIViewController? { nil }
  }
  public var utilities: Utilities? { nil }
}
open class BaseModule {
  public weak private(set) var appContext: AppContext?
  public init() {}
  public func sendEvent(_ name: String, _ body: [String: Any?] = [:]) {}
}
public typealias Module = AnyModule & BaseModule

public func Name(_ name: String) -> any AnyDefinition { Said() }
public func Events(_ names: String...) -> any AnyDefinition { Said() }
public func OnCreate(@_implicitSelfCapture _ body: @escaping () -> Void) -> any AnyDefinition { Said() }
public func OnDestroy(@_implicitSelfCapture _ body: @escaping () -> Void) -> any AnyDefinition { Said() }
public func OnStartObserving(@_implicitSelfCapture _ body: @escaping () -> Void) -> any AnyDefinition { Said() }
public func OnStopObserving(@_implicitSelfCapture _ body: @escaping () -> Void) -> any AnyDefinition { Said() }
public func Constant<R>(_ name: String, @_implicitSelfCapture _ body: @escaping () -> R) -> any AnyDefinition { Said() }
public func Function<each A, R>(_ name: String, @_implicitSelfCapture _ body: @escaping (repeat each A) throws -> R) -> any AnyDefinition { Said() }
public func AsyncFunction<each A, R>(_ name: String, @_implicitSelfCapture _ body: @escaping (repeat each A) throws -> R) -> Said { Said() }
public func AsyncFunction<each A, R>(_ name: String, @_implicitSelfCapture _ body: @escaping (repeat each A) async throws -> R) -> Said { Said() }

open class BaseExpoAppDelegateSubscriber: UIResponder {
  public override required init() { super.init() }
}
@objc public protocol ExpoAppDelegateSubscriberProtocol: UIApplicationDelegate {}
public typealias ExpoAppDelegateSubscriber = BaseExpoAppDelegateSubscriber & ExpoAppDelegateSubscriberProtocol

public struct Promise {
  public func resolve(_ value: Any? = nil) {}
  public func reject(_ error: Exception) {}
}

open class ExpoView: UIView {
  public weak var appContext: AppContext?
  public required init(appContext: AppContext? = nil) {
    self.appContext = appContext
    super.init(frame: .zero)
  }
  @available(*, unavailable)
  public required init?(coder: NSCoder) { nil }
}
public final class EventDispatcher {
  public init(_ name: String? = nil) {}
  public func callAsFunction(_ said: [String: Any]) {}
  public func callAsFunction() {}
}
public func View<ViewType: UIView>(_ view: ViewType.Type, _ parts: () -> any AnyDefinition) -> any AnyDefinition { Said() }

open class Exception: Error, CustomStringConvertible {
  public init() {}
  open var reason: String { "" }
  public var description: String { reason }
}
