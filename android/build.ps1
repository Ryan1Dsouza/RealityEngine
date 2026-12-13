param([switch]$UseExistingDist)
$ErrorActionPreference = 'Stop'
if (-not $env:ANDROID_HOME) {
    $env:ANDROID_HOME = if ($env:ANDROID_SDK_ROOT) { $env:ANDROID_SDK_ROOT } else { "$env:LOCALAPPDATA\Android\Sdk" }
}
$tools = Join-Path $env:ANDROID_HOME 'build-tools\35.0.0'
if (!(Test-Path "$tools\aapt.exe")) { throw 'Install Android SDK build-tools 35.0.0 and platform 35. Set ANDROID_HOME to your SDK folder.' }
function Assert-ToolSuccess($name) {
    if ($LASTEXITCODE -ne 0) { throw "$name exited with code $LASTEXITCODE" }
}

Push-Location $PSScriptRoot
try {
    if (!$UseExistingDist) {
        Push-Location ..
        try {
            if (!(Test-Path node_modules)) {
                npm.cmd ci
                Assert-ToolSuccess 'npm ci'
            }
            npm.cmd run build
            Assert-ToolSuccess 'npm build'
        } finally { Pop-Location }
    }
    $assets = 'index.html','lab.css','lab.js'
    foreach ($file in $assets) {
        if (!(Test-Path "../dist/$file")) { throw "Missing dist/$file" }
    }
    $model = 'hand_landmarker.task'
    if ((Get-FileHash "app/src/main/assets/$model").Hash -ne 'FBC2A30080C3C557093B5DDFC334698132EB341044CCEE322CCF8BCF3607CDE1') {
        throw 'Bundled hand model is missing or has changed.'
    }

    .\gradlew.bat :app:assembleDebug
    Assert-ToolSuccess 'Gradle'
    $apk = (Resolve-Path 'app/build/outputs/apk/debug/app-debug.apk').Path
    & "$tools\apksigner.bat" verify $apk
    Assert-ToolSuccess 'APK signature verification'
    & "$tools\zipalign.exe" -c -P 16 4 $apk
    Assert-ToolSuccess 'APK alignment'
    $permissions = & "$tools\aapt.exe" dump permissions $apk
    Assert-ToolSuccess 'Manifest inspection'
    if (($permissions -match 'android.permission.INTERNET') -or !($permissions -match 'android.permission.CAMERA')) {
        throw "Unexpected permissions. $permissions"
    }
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $zip = [System.IO.Compression.ZipFile]::OpenRead($apk)
    try {
        foreach ($entry in ($assets + $model)) {
            if (!$zip.GetEntry("assets/$entry")) { throw "Missing $entry in APK" }
        }
    } finally { $zip.Dispose() }
    Write-Output "APK ready at $apk"
    Write-Output "SHA256 $((Get-FileHash $apk).Hash)"
} finally { Pop-Location }
