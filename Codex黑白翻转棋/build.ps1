$ErrorActionPreference = 'Stop'
$env:TEMP = 'D:\CodexTemp'
$env:TMP = $env:TEMP
if (-not $env:ANDROID_HOME -and -not $env:ANDROID_SDK_ROOT -and
    (Test-Path -LiteralPath 'K:\ai-model\toolchains\android\sdk')) {
    $env:ANDROID_HOME = 'K:\ai-model\toolchains\android\sdk'
}
if (-not $env:JAVA_HOME -and
    (Test-Path -LiteralPath 'D:\Program Files\Android\Android Studio\jbr\bin\javac.exe')) {
    $env:JAVA_HOME = 'D:\Program Files\Android\Android Studio\jbr'
}
python -B -X utf8 (Join-Path $PSScriptRoot 'tools\build.py') @args
if ($LASTEXITCODE -ne 0) { throw 'APK build or verification failed.' }
