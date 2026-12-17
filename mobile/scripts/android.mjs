import { spawnSync, spawn } from 'node:child_process';
import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));
if (process.platform !== 'win32') {
  const apk = process.argv[2] === 'apk';
  const result = spawnSync(
    apk ? './gradlew' : process.execPath,
    apk
      ? ['assembleRelease']
      : [
          resolve(
            root,
            'node_modules/@react-native-community/cli/build/bin.js',
          ),
          'run-android',
        ],
    {
      cwd: apk ? resolve(root, 'android') : root,
      stdio: 'inherit',
      env: process.env,
    },
  );
  process.exit(result.status ?? 1);
}
const sdk = process.env.ANDROID_HOME || 'D:\\Android\\Sdk';
let java = process.env.JAVA_HOME;
const portableJava = 'D:\\Android\\Java';
if (existsSync(portableJava)) {
  const jdk = readdirSync(portableJava).find(
    n => n.includes('jdk17') && n.endsWith('win_x64'),
  );
  if (jdk) java = resolve(portableJava, jdk);
}
const microsoft = 'C:\\Program Files\\Microsoft';
if (existsSync(microsoft)) {
  const jdk = readdirSync(microsoft).find(n => n.startsWith('jdk-17'));
  if (jdk) java = resolve(microsoft, jdk);
}
if (!java || !existsSync(resolve(java, 'bin/java.exe')))
  throw new Error('Install JDK 17 and set JAVA_HOME.');
if (!existsSync(resolve(sdk, 'platform-tools/adb.exe')))
  throw new Error('Android SDK not found. Set ANDROID_HOME.');
const env = {
  ...process.env,
  JAVA_HOME: java,
  ANDROID_HOME: sdk,
  ANDROID_SDK_ROOT: sdk,
  GRADLE_USER_HOME: 'D:\\Android\\Gradle',
  PATH: `${java}\\bin;${sdk}\\platform-tools;${sdk}\\emulator;${process.env.PATH}`,
};
writeFileSync(
  resolve(root, 'android/local.properties'),
  `sdk.dir=${sdk.replaceAll('\\', '/')}\n`,
);
const mode = process.argv[2] || 'run';
if (mode === 'apk') {
  const result = spawnSync(
    'cmd.exe',
    ['/d', '/c', 'gradlew.bat assembleRelease'],
    { cwd: resolve(root, 'android'), env, stdio: 'inherit' },
  );
  process.exit(result.status ?? 1);
}
const adb = resolve(sdk, 'platform-tools/adb.exe');
const devices =
  spawnSync(adb, ['devices'], { env, encoding: 'utf8' }).stdout || '';
if (!/\tdevice\b/.test(devices)) {
  const emulator = resolve(sdk, 'emulator/emulator.exe');
  const avds =
    spawnSync(emulator, ['-list-avds'], { env, encoding: 'utf8' })
      .stdout?.trim()
      .split(/\r?\n/)
      .filter(Boolean) || [];
  if (!avds.length)
    throw new Error(
      'No phone or emulator. Create MIRA_Pixel in Android Studio Device Manager.',
    );
  spawn(
    emulator,
    ['-avd', avds.includes('MIRA_Pixel') ? 'MIRA_Pixel' : avds[0]],
    { env, detached: true, stdio: 'ignore', windowsHide: false },
  ).unref();
  // Launching a visible emulator is the explicit purpose of the run command.
  const wait = spawnSync(adb, ['wait-for-device'], {
    env,
    stdio: 'inherit',
    timeout: 180000,
  });
  if (wait.error) throw wait.error;
}
spawnSync(adb, ['reverse', 'tcp:3001', 'tcp:3001'], { env, stdio: 'inherit' });
const cli = resolve(
  root,
  'node_modules/@react-native-community/cli/build/bin.js',
);
const result = spawnSync(
  process.execPath,
  [cli, 'run-android', ...process.argv.slice(3)],
  { cwd: root, env, stdio: 'inherit' },
);
process.exit(result.status ?? 1);
