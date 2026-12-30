// Only for look-at-swift.sh, like ExpoModulesCore.swift beside it: what our Swift uses of React Native, with the same names.

@_exported import UIKit

open class RCTBundleConfiguration: NSObject {}
open class RCTDevMenuConfiguration: NSObject {
  public class func `default`() -> Self { fatalError("Only to look at") }
}
open class RCTRootViewFactory: NSObject {
  public func initializeReactHost(
    withLaunchOptions launchOptions: [AnyHashable: Any]?,
    bundleConfiguration: RCTBundleConfiguration,
    devMenuConfiguration: RCTDevMenuConfiguration
  ) {}
}
open class RCTReactNativeFactory: NSObject {
  public var rootViewFactory: RCTRootViewFactory { fatalError("Only to look at") }
  public var bundleConfiguration = RCTBundleConfiguration()
  public var devMenuConfiguration: RCTDevMenuConfiguration?
}
