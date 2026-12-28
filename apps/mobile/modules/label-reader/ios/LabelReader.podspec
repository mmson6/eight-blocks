Pod::Spec.new do |s|
  s.name           = 'LabelReader'
  s.version        = '1.0.0'
  s.summary        = 'Reads the label of a coffee bag on the phone.'
  s.description    = 'Reads what is written on a picture. Nothing leaves the phone.'
  s.license        = 'UNLICENSED'
  s.author         = 'Eight Blocks'
  s.homepage       = 'https://eightblocks.market'
  s.platforms      = { :ios => '18.0' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'Vision', 'ImageIO'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = "**/*.swift"
end
