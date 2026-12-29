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

foreach ($font in @("Inter-Regular.ttf", "Inter-Medium.ttf", "GeistMono-Regular.ttf")) {
  Copy-Item (Join-Path $Root "pkg\kit\fonts\$font") (Join-Path $Stage "fonts\$font") -Force
}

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

$Parts = $Version.Split(".")
$Major = if ($Parts.Length -gt 0) { $Parts[0] } else { "0" }
$Minor = if ($Parts.Length -gt 1) { $Parts[1] } else { "0" }
$Patch = if ($Parts.Length -gt 2) { ($Parts[2] -replace "[^0-9].*", "") } else { "0" }
$RcPath = Join-Path $OutDir "tabaaq.rc"
@"
1 ICON "$($IcoPath.Replace('\', '\\'))"
1 VERSIONINFO
FILEVERSION $Major,$Minor,$Patch,0
PRODUCTVERSION $Major,$Minor,$Patch,0
FILEFLAGSMASK 0x3fL
FILEFLAGS 0x0L
FILEOS 0x40004L
FILETYPE 0x1L
FILESUBTYPE 0x0L
BEGIN
  BLOCK "StringFileInfo"
  BEGIN
    BLOCK "040904b0"
    BEGIN
      VALUE "CompanyName", "Zohaib Akber"
      VALUE "FileDescription", "Tabaaq inventory desktop app"
      VALUE "FileVersion", "$Version"
      VALUE "InternalName", "tabaaq"
      VALUE "OriginalFilename", "tabaaq.exe"
      VALUE "ProductName", "Tabaaq"
      VALUE "ProductVersion", "$Version"
    END
  END
  BLOCK "VarFileInfo"
  BEGIN
    VALUE "Translation", 0x409, 1200
  END
END
"@ | Set-Content -Path $RcPath -Encoding ASCII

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
