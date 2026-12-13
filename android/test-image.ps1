$ErrorActionPreference = "Stop"
$folder = Join-Path $PSScriptRoot 'app/build/generated/testImages'
New-Item -ItemType Directory -Force $folder | Out-Null
$image = Join-Path $folder 'pointing_up.jpg'
if (!(Test-Path $image)) {
    Invoke-WebRequest -Uri 'https://storage.googleapis.com/mediapipe-assets/pointing_up.jpg' -OutFile $image
}
if ((Get-FileHash $image).Hash -ne 'ECF8CA2611D08FA25948A4FC10710AF9120E88243A54DA6356BACEA17FF3E36E') {
    throw 'Unexpected test image hash'
}
