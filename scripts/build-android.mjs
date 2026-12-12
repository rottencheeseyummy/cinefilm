import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const ANDROID_DIR = path.join(ROOT, 'android');
const APP_DIR = path.join(ANDROID_DIR, 'app');
const RELEASE_DIR = path.join(ROOT, 'release', 'android');
const KEYSTORE_PATH = path.join(ANDROID_DIR, 'cinefilm-release.keystore');

const JDK17 = 'C:\\Program Files\\Eclipse Adoptium\\jdk-17.0.21.10002-hotspot';
const ANDROID_SDK = path.join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk');

const env = {
  ...process.env,
  JAVA_HOME: fs.existsSync(JDK17) ? JDK17 : process.env.JAVA_HOME,
  ANDROID_HOME: fs.existsSync(ANDROID_SDK) ? ANDROID_SDK : process.env.ANDROID_HOME,
  ANDROID_SDK_ROOT: fs.existsSync(ANDROID_SDK) ? ANDROID_SDK : process.env.ANDROID_SDK_ROOT,
};
if (env.JAVA_HOME) {
  env.PATH = `${path.join(env.JAVA_HOME, 'bin')};${env.PATH}`;
}

function run(cmd, cwd = ROOT) {
  console.log(`\n> ${cmd}`);
  execSync(cmd, { cwd, env, stdio: 'inherit' });
}

// 1. Add Android platform if missing
if (!fs.existsSync(ANDROID_DIR)) {
  run('npx cap add android');
}

// 2. Sync web assets + plugins
run('npx cap sync android');

// 3. Apply custom Cinefilm icons into android/app/src/main/res/mipmap-*
run('node scripts/generate-icons.mjs --android-only');

// 4. Patch AndroidManifest.xml for cleartext traffic, hardware acceleration & smooth orientation changes
const manifestPath = path.join(APP_DIR, 'src', 'main', 'AndroidManifest.xml');
let manifest = fs.readFileSync(manifestPath, 'utf8');
if (!manifest.includes('usesCleartextTraffic')) {
  manifest = manifest.replace(
    '<application',
    '<application\n        android:usesCleartextTraffic="true"\n        android:hardwareAccelerated="true"'
  );
}
if (!manifest.includes('ACCESS_NETWORK_STATE')) {
  manifest = manifest.replace(
    '<uses-permission android:name="android.permission.INTERNET" />',
    '<uses-permission android:name="android.permission.INTERNET" />\n    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />'
  );
}
fs.writeFileSync(manifestPath, manifest, 'utf8');

// 5. Ensure local.properties points to Android SDK
const localPropsPath = path.join(ANDROID_DIR, 'local.properties');
const escapedSdk = ANDROID_SDK.replace(/\\/g, '\\\\').replace(/:/g, '\\:');
fs.writeFileSync(localPropsPath, `sdk.dir=${escapedSdk}\n`, 'utf8');

// 6. Generate release signing keystore if missing
if (!fs.existsSync(KEYSTORE_PATH)) {
  run(
    `keytool -genkeypair -v -keystore "${KEYSTORE_PATH}" -alias cinefilm -keyalg RSA -keysize 2048 -validity 10000 -storepass cinefilm2026 -keypass cinefilm2026 -dname "CN=Cinefilm, OU=Cinema, O=rottencheeseyummy, L=Jakarta, ST=JK, C=ID"`
  );
}

// 7. Patch app/build.gradle for release signing & ABI splits (universal + arm64-v8a + armeabi-v7a + x86_64)
const gradlePath = path.join(APP_DIR, 'build.gradle');
let gradle = fs.readFileSync(gradlePath, 'utf8');
if (!gradle.includes('cinefilm-release.keystore')) {
  const signingAndSplits = `
    signingConfigs {
        release {
            storeFile file("../cinefilm-release.keystore")
            storePassword "cinefilm2026"
            keyAlias "cinefilm"
            keyPassword "cinefilm2026"
        }
    }
    splits {
        abi {
            enable true
            reset()
            include "arm64-v8a", "armeabi-v7a", "x86_64"
            universalApk true
        }
    }
`;
  gradle = gradle.replace('buildTypes {', `${signingAndSplits}\n    buildTypes {`);
  gradle = gradle.replace(
    /release\s*\{([\s\S]*?)minifyEnabled\s+false/,
    `release {$1signingConfig signingConfigs.release\n            minifyEnabled false`
  );
  fs.writeFileSync(gradlePath, gradle, 'utf8');
}

// 7b. Ensure root build.gradle forces Java 17 compatibility across Capacitor 7 subprojects
const rootGradlePath = path.join(ANDROID_DIR, 'build.gradle');
let rootGradle = fs.readFileSync(rootGradlePath, 'utf8');
if (!rootGradle.includes('JavaVersion.VERSION_17')) {
  rootGradle += `\nsubprojects {\n    afterEvaluate { project ->\n        if (project.hasProperty("android")) {\n            project.android {\n                compileOptions {\n                    sourceCompatibility JavaVersion.VERSION_17\n                    targetCompatibility JavaVersion.VERSION_17\n                }\n            }\n        }\n        project.tasks.withType(JavaCompile).configureEach {\n            sourceCompatibility = JavaVersion.VERSION_17\n            targetCompatibility = JavaVersion.VERSION_17\n        }\n    }\n}\n`;
  fs.writeFileSync(rootGradlePath, rootGradle, 'utf8');
}

// 8. Build signed Release APKs (all ABIs + universal)
run('gradlew.bat assembleRelease --no-daemon', ANDROID_DIR);

// 9. Collect and rename APKs cleanly to release/android/
fs.mkdirSync(RELEASE_DIR, { recursive: true });
const apkOutDir = path.join(APP_DIR, 'build', 'outputs', 'apk', 'release');
const files = fs.readdirSync(apkOutDir).filter((f) => f.endsWith('.apk'));

for (const file of files) {
  let targetName = `Cinefilm-1.1.1-Android-TV-${file}`;
  if (file.includes('universal')) targetName = 'Cinefilm-1.1.1-Android-TV-universal.apk';
  else if (file.includes('arm64-v8a')) targetName = 'Cinefilm-1.1.1-Android-TV-arm64-v8a.apk';
  else if (file.includes('armeabi-v7a')) targetName = 'Cinefilm-1.1.1-Android-TV-armeabi-v7a.apk';
  else if (file.includes('x86_64')) targetName = 'Cinefilm-1.1.1-Android-TV-x86_64.apk';

  const src = path.join(apkOutDir, file);
  const dst = path.join(RELEASE_DIR, targetName);
  fs.copyFileSync(src, dst);
  const sizeMb = (fs.statSync(dst).size / (1024 * 1024)).toFixed(2);
  console.log(`APK ready: ${dst} (${sizeMb} MB)`);
}
