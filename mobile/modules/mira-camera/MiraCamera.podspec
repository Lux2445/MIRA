Pod::Spec.new do |s|
  s.name = 'MiraCamera'
  s.version = '1.0.0'
  s.summary = 'Native MediaPipe camera for MIRA'
  s.homepage = 'https://github.com/Lux2445/Imcon'
  s.license = { :type => 'Proprietary', :text => 'MIRA project source.' }
  s.author = 'MIRA'
  s.source = { :git => 'https://github.com/Lux2445/Imcon.git', :tag => s.version.to_s }
  s.platform = :ios, '15.1'
  s.swift_version = '5.0'
  s.source_files = 'ios/**/*.{h,m,mm,swift}'
  s.resource_bundles = { 'MiraCameraModels' => ['assets/*.task'] }
  s.dependency 'React-Core'
  s.dependency 'MediaPipeTasksVision', '0.10.32'
end

