import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// react-native-tts 4.1.1 ships a Gradle 1.x build file. Use the app's modern
// Android plugin and RN dependency; keep this reproducible after npm ci.
const root = new URL('../node_modules/react-native-tts/', import.meta.url);
const pkg = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'));
if (pkg.version !== '4.1.1')
  throw new Error('Review the TTS compatibility patch for the new version.');
writeFileSync(
  new URL('android/build.gradle', root),
  `apply plugin: 'com.android.library'
android {
    namespace 'net.no_mad.tts'
    compileSdkVersion rootProject.ext.compileSdkVersion
    defaultConfig {
        minSdkVersion rootProject.ext.minSdkVersion
        targetSdkVersion rootProject.ext.targetSdkVersion
    }
}
repositories { google(); mavenCentral() }
dependencies { implementation 'com.facebook.react:react-android' }
`,
);
const manifest = new URL('android/src/main/AndroidManifest.xml', root);
writeFileSync(
  manifest,
  readFileSync(manifest, 'utf8').replace(' package="net.no_mad.tts"', ''),
);
const java = new URL(
  'android/src/main/java/net/no_mad/tts/TextToSpeechModule.java',
  root,
);
writeFileSync(
  java,
  readFileSync(java, 'utf8')
    .replaceAll(
      'getCurrentActivity().startActivity(intent)',
      'getReactApplicationContext().getCurrentActivity().startActivity(intent)',
    )
    .replaceAll(
      'getReactApplicationContext().getReactApplicationContext()',
      'getReactApplicationContext()',
    ),
);
console.log('Applied react-native-tts Android compatibility patch.');
