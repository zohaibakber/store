param(
  [string]$Version = "0.4.0",
  [string]$Entry = "desktop.main",
  [string]$OutDir = "dist-package\windows",
  [string]$ExePath = ""
)

$ErrorActionPreference = "Stop"

$Root = (Resolve-Path "$PSScriptRoot\..\..").Path
Set-Location $Root
# makensis reads relative paths from its script's folder.
if (-not [IO.Path]::IsPathRooted($OutDir)) { $OutDir = Join-Path $Root $OutDir }

$Stage = Join-Path $OutDir "stage"
if (Test-Path $Stage) { Remove-Item $Stage -Recurse -Force }
New-Item -ItemType Directory -Path (Join-Path $Stage "fonts") -Force | Out-Null

$TargetExe = Join-Path $Stage "tabaaq.exe"
if ($ExePath -ne "") {
  Copy-Item $ExePath $TargetExe -Force
} else {
  $Release = Join-Path $Root "pkg\desktop\release.blood"
  $Kept = [IO.File]::ReadAllText($Release)
  try {
    [IO.File]::WriteAllText($Release, ($Kept -replace '(?m)^pub const VERSION: str = "[^"]*"', "pub const VERSION: str = `"$Version`""))
    blood build $Entry -o $TargetExe
    if ($LASTEXITCODE -ne 0) { throw "blood build failed with $LASTEXITCODE" }
  } finally {
    [IO.File]::WriteAllText($Release, $Kept)
  }
  $Bytes = [Text.Encoding]::GetEncoding(28591).GetString([IO.File]::ReadAllBytes($TargetExe))
  if (-not $Bytes.Contains($Version)) { throw "the app does not carry version $Version" }
}

Copy-Item (Join-Path $Root "pkg\kit\fonts\*.ttf") (Join-Path $Stage "fonts") -Force

$vcRuntime = "$env:SystemRoot\System32\vcruntime140.dll"
if (Test-Path $vcRuntime) {
  Copy-Item $vcRuntime (Join-Path $Stage "vcruntime140.dll") -Force
}

$IcoPath = Join-Path $Stage "tabaaq.ico"
Copy-Item (Join-Path $Root "pkg\desktop\icon.ico") $IcoPath -Force

$SetupExe = Join-Path $OutDir "Tabaaq-Windows-$Version-Setup.exe"
if (Test-Path $SetupExe) { Remove-Item $SetupExe -Force }

$Makensis = Get-Command makensis -ErrorAction SilentlyContinue
if (-not $Makensis) {
  $fallback = "C:\Program Files (x86)\NSIS\makensis.exe"
  if (Test-Path $fallback) { $Makensis = $fallback } else { throw "makensis not found" }
} else {
  $Makensis = $Makensis.Source
}

& $Makensis "/DAPP_VERSION=$Version" "/DSTAGE_DIR=$Stage" "/DOUT_FILE=$SetupExe" "/DAPP_ICON=$IcoPath" (Join-Path $PSScriptRoot "tabaaq.nsi")
if ($LASTEXITCODE -ne 0) { throw "makensis failed with $LASTEXITCODE" }

python (Join-Path $PSScriptRoot "make-manifest.py") $Version $SetupExe (Join-Path $OutDir "latest.yml")
Write-Host "built $SetupExe"
