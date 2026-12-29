param(
  [string]$Version = "0.4.0",
  [string]$Entry = "kit.gallery.main",
  [string]$OutDir = "dist-package\windows",
  [string]$ExePath = ""
)

$ErrorActionPreference = "Stop"

$Root = (Resolve-Path "$PSScriptRoot\..\..").Path
Set-Location $Root

$Stage = Join-Path $OutDir "stage"
if (Test-Path $Stage) { Remove-Item $Stage -Recurse -Force }
New-Item -ItemType Directory -Path (Join-Path $Stage "fonts") -Force | Out-Null

$TargetExe = Join-Path $Stage "tabaaq.exe"
if ($ExePath -ne "") {
  Copy-Item $ExePath $TargetExe -Force
} else {
  blood build $Entry -o $TargetExe
  if ($LASTEXITCODE -ne 0) { throw "blood build failed with $LASTEXITCODE" }
}

Copy-Item (Join-Path $Root "pkg\kit\fonts\*.ttf") (Join-Path $Stage "fonts") -Force

$vcRuntime = "$env:SystemRoot\System32\vcruntime140.dll"
if (Test-Path $vcRuntime) {
  Copy-Item $vcRuntime (Join-Path $Stage "vcruntime140.dll") -Force
}

$IcoPath = Join-Path $Stage "tabaaq.ico"
$Sizes = @(16, 24, 32, 48, 64, 128, 256)
$PngEntries = @()
foreach ($s in $Sizes) {
  $p = Join-Path $Root "apps\desktop\assets\prod\icons\${s}x${s}.png"
  $bytes = [System.IO.File]::ReadAllBytes($p)
  $PngEntries += [PSCustomObject]@{ Size = $s; Bytes = $bytes }
}

$fs = [System.IO.File]::Create($IcoPath)
$bw = New-Object System.IO.BinaryWriter($fs)
$bw.Write([uint16]0)
$bw.Write([uint16]1)
$bw.Write([uint16]$PngEntries.Count)
$offset = 6 + 16 * $PngEntries.Count
foreach ($e in $PngEntries) {
  $dim = if ($e.Size -ge 256) { [byte]0 } else { [byte]$e.Size }
  $bw.Write($dim)
  $bw.Write($dim)
  $bw.Write([byte]0)
  $bw.Write([byte]0)
  $bw.Write([uint16]1)
  $bw.Write([uint16]32)
  $bw.Write([uint32]$e.Bytes.Length)
  $bw.Write([uint32]$offset)
  $offset += $e.Bytes.Length
}
foreach ($e in $PngEntries) {
  $bw.Write($e.Bytes)
}
$bw.Close()
$fs.Close()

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
