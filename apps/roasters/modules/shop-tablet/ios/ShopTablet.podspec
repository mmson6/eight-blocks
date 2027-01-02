Pod::Spec.new do |s|
  s.name           = 'ShopTablet'
  s.version        = '1.0.0'
  s.summary        = 'How the tablet of a shop is.'
  s.description    = 'Its battery, how loud it is, and where its sound goes.'
  s.license        = 'UNLICENSED'
  s.author         = 'Eight Blocks'
  s.homepage       = 'https://eightblocks.market'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'AVFAudio', 'GameController', 'UIKit', 'WidgetKit'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = "**/*.swift"
end
