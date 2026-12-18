# Local Expo module (apps/mobile/modules), autolinked: no package.json, so the version is fixed here.
Pod::Spec.new do |s|
  s.name           = 'DevicePrivacy'
  s.version        = '1.0.0'
  s.summary        = 'Device privacy of E-Deep: backup exclusion and app switcher preview (D57).'
  s.description    = s.summary
  s.license        = { type: 'UNLICENSED' }
  s.author         = 'E-Deep'
  s.homepage       = 'https://edeep-diving.com'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = '**/*.{h,m,swift}'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
