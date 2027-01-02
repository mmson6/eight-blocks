Pod::Spec.new do |s|
  s.name           = 'EightBlocksPhone'
  s.version        = '1.0.0'
  s.summary        = 'What both of our apps need from an iPhone.'
  s.description    = 'Starts our own code when nobody looks at the app: for an answer under a notice, and for a word of our server.'
  s.license        = 'UNLICENSED'
  s.author         = 'Eight Blocks'
  s.homepage       = 'https://eightblocks.market'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'Expo'
  s.dependency 'ExpoModulesCore'
  s.dependency 'ExpoNotifications'
  s.frameworks = 'UIKit', 'UserNotifications'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = "**/*.swift"
end
