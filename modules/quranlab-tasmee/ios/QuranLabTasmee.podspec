Pod::Spec.new do |s|
  s.name           = 'QuranLabTasmee'
  s.version        = '0.1.0'
  s.summary        = 'The tasmee engine on iPhone.'
  s.description    = 'A bridge over the Quran Lab TajweedFormer SDK: it hears, the app judges.'
  s.author         = ''
  s.homepage       = 'https://almahajja.app'
  s.license        = { :type => 'UNLICENSED' }
  s.platforms      = { :ios => '16.4' }
  s.source         = { :git => '' }
  s.swift_version  = '5.9'
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks     = 'AVFoundation', 'AudioToolbox', 'CoreHaptics'
  s.source_files   = '**/*.{h,m,mm,swift}'

  # The SDK has no Intel simulator slice.
  arm_only = { 'EXCLUDED_ARCHS[sdk=iphonesimulator*]' => 'x86_64' }
  # A static pod packs every package it depends on into its own archive, and the app would then hold
  # the SDK twice (the link stops on duplicate symbols): its objects stay out of ours. These are the
  # targets of the package's Package.swift: check them when the version changes.
  s.pod_target_xcconfig  = arm_only.merge('EXCLUDED_SOURCE_FILE_NAMES' => 'TajweedFormer.o COpus.o CTajweedReference.o')
  s.user_target_xcconfig = arm_only

  # The SDK comes as a Swift package only. This lets the module compile against it; the app target
  # links and embeds it (plugins/withQuranLabTasmee.js). Keep the two versions the same.
  spm_dependency(s,
    url: 'https://github.com/Quran-Lab/tajweedformer-apple',
    requirement: { kind: 'exactVersion', version: '4.1.1' },
    products: ['TajweedFormer'])
end
