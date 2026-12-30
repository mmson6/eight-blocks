Pod::Spec.new do |s|
  s.name           = 'Wallet'
  s.version        = '1.0.0'
  s.summary        = 'Puts a pickup into Apple Wallet.'
  s.description    = 'The button that Apple draws for it, and the sheet in which somebody looks at the card first.'
  s.license        = 'UNLICENSED'
  s.author         = 'Eight Blocks'
  s.homepage       = 'https://eightblocks.market'
  s.platforms      = { :ios => '18.0' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'PassKit', 'UIKit'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = "**/*.swift"
end
