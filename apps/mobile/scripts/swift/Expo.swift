// Only for look-at-swift.sh, like ExpoModulesCore.swift beside it.

import React
import UIKit

public protocol ExpoReactNativeFactoryProvider: AnyObject {
  var window: UIWindow? { get set }
  var reactNativeFactory: RCTReactNativeFactory? { get }
}
