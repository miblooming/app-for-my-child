"""Build and verify an offline Android APK with the installed SDK, without Gradle."""
from pathlib import Path
import argparse
import hashlib
import json
import os
import shutil
import subprocess
import sys
import xml.etree.ElementTree as ET
import zipfile

ROOT = Path(__file__).resolve().parents[1]
REPO = ROOT.parent
APP = ROOT / 'app' / 'src' / 'main'
BUILD = ROOT / 'build'
APK = BUILD / 'Reversi.apk'

# Use the same SDK and JDK discovery as the repository's native countdown app.
sys.path.insert(0, str(REPO / '倒计时APP' / 'tools'))
from build_env import android_sdk, build_tools, java_home


def run(*args, **kwargs):
    return subprocess.run([str(arg) for arg in args], check=True, cwd=ROOT, **kwargs)


def build_apk():
    sdk = android_sdk()
    platform = sdk / 'platforms' / 'android-35' / 'android.jar'
    tools = build_tools(sdk)
    jdk = java_home() / 'bin'
    java = jdk / 'java.exe'
    for name in ['classes', 'dex']:
        (BUILD / name).mkdir(parents=True, exist_ok=True)

    run(tools / 'aapt2.exe', 'compile', '--dir', 'app/src/main/res', '-o', 'build/resources.zip')
    run(tools / 'aapt2.exe', 'link', '-o', 'build/base.apk', '--manifest',
        'app/src/main/AndroidManifest.xml', '-I', platform, '-A', 'app/src/main/assets',
        '-0', 'ogg', '-0', 'mp3', '-0', 'wav', 'build/resources.zip')

    run(jdk / 'javac.exe', '--release', '8', '-encoding', 'UTF-8', '-classpath', platform,
        '-d', BUILD / 'classes', *sorted((APP / 'java').rglob('*.java')))
    classes_jar = BUILD / 'classes.jar'
    with zipfile.ZipFile(classes_jar, 'w') as jar:
        for file in sorted((BUILD / 'classes').rglob('*.class')):
            jar.write(file, file.relative_to(BUILD / 'classes').as_posix())

    min_sdk = ET.parse(APP / 'AndroidManifest.xml').find('uses-sdk').get(
        '{http://schemas.android.com/apk/res/android}minSdkVersion')
    run(java, '-cp', tools / 'lib' / 'd8.jar', 'com.android.tools.r8.D8',
        '--lib', platform, '--min-api', min_sdk, '--output', BUILD / 'dex', classes_jar)
    with zipfile.ZipFile(BUILD / 'base.apk') as base, zipfile.ZipFile(BUILD / 'unsigned.apk', 'w') as apk:
        for info in base.infolist():
            apk.writestr(info, base.read(info))
        apk.write(BUILD / 'dex' / 'classes.dex', 'classes.dex')
        apk.write(REPO / 'LICENSE', 'assets/LICENSE.txt')
        apk.writestr('assets/NOTICE.txt', 'Copyright (c) 2026 miblooming\n'
                     'Licensed under the PolyForm Noncommercial License 1.0.0. See LICENSE.txt.\n')
    run(tools / 'zipalign.exe', '-f', '4', 'build/unsigned.apk', 'build/aligned.apk')

    signing = ROOT / 'signing'
    signing.mkdir(exist_ok=True)
    keystore = signing / 'local-app.jks'
    if not keystore.exists():
        run(jdk / 'keytool.exe', '-genkeypair', '-noprompt', '-keystore', keystore,
            '-storepass', 'android', '-keypass', 'android', '-alias', 'local-app', '-keyalg', 'RSA',
            '-keysize', '2048', '-validity', '10000', '-dname', 'CN=Reversi Local App, O=Personal, C=CN')
    signer = [java, '-jar', tools / 'lib' / 'apksigner.jar']
    run(*signer, 'sign', '--ks', keystore, '--ks-key-alias', 'local-app', '--ks-pass',
        'pass:android', '--key-pass', 'pass:android', '--out', APK, BUILD / 'aligned.apk')
    run(*signer, 'verify', '--verbose', APK)
    run(tools / 'zipalign.exe', '-c', '4', 'build/Reversi.apk')
    run(tools / 'aapt2.exe', 'dump', 'badging', 'build/Reversi.apk')
    with zipfile.ZipFile(APK) as packaged:
        asset_dir = APP / 'assets'
        for asset in asset_dir.rglob('*'):
            if asset.is_file():
                name = 'assets/' + asset.relative_to(asset_dir).as_posix()
                if packaged.read(name) != asset.read_bytes():
                    raise SystemExit(f'APK contains an outdated asset: {name}')
        jobs = json.loads((ROOT / 'tools' / 'voice-jobs.json').read_text(encoding='utf-8'))
        audio_files = ['flip-piece.ogg', 'gymnopedie-no-1.mp3'] + [job['id'] + '.wav' for job in jobs]
        for name in audio_files:
            entry = packaged.getinfo('assets/audio/' + name)
            if entry.compress_type != zipfile.ZIP_STORED:
                raise SystemExit(f'Android cannot open compressed audio asset: {name}')


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--deliver', action='store_true', help='Copy the verified APK to 交付文件')
    args = parser.parse_args()
    build_apk()
    digest = hashlib.sha256(APK.read_bytes()).hexdigest()
    (BUILD / 'SHA256.txt').write_text(f'{digest}  {APK.name}\n', encoding='utf-8')
    if args.deliver:
        target = ROOT / '交付文件' / '黑白翻转棋.apk'
        target.parent.mkdir(exist_ok=True)
        staged = BUILD / 'delivery.apk'
        shutil.copy2(APK, staged)
        os.replace(staged, target)
        print(f'Delivery APK: {target}')
    print(f'SHA-256: {digest}')


if __name__ == '__main__':
    main()
