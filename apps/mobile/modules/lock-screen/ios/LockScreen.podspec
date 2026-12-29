Pod::Spec.new do |s|
  s.name           = 'LockScreen'
  s.version        = '1.0.0'
  s.summary        = 'The order on the lock screen of an iPhone.'
  s.description    = 'Begins, changes and ends the cards of our orders, and answers a tap while the app is closed.'
  s.license        = 'UNLICENSED'
  s.author         = 'Eight Blocks'
  s.homepage       = 'https://eightblocks.market'
  s.platforms      = { :ios => '18.0' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'ActivityKit', 'CoreSpotlight', 'UIKit', 'WidgetKit'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = "**/*.swift"
end
