<#
.SYNOPSIS
  Builds the macOS app (arm64) with its converter and vNAS, and the disk image; with -Sign both are
  signed with the Developer ID, notarized and stapled, and the updater archive is made too.

.DESCRIPTION
  Runs on a Mac, with the private vNAS crate checked out as ../towercab-3d-vnas beside this repo.
  The assets land in .tmp/macos-release, which is emptied before anything is built:
    TowerCab.3D_<version>_aarch64.dmg             (-Sign)
    TowerCab.3D_<version>_aarch64_unsigned.dmg    (without -Sign)
    TowerCab.3D_<version>_aarch64.app.tar.gz      (-Sign)
    TowerCab.3D_<version>_aarch64.app.tar.gz.sig  (-Sign)

  With -Sign the signing material arrives in environment variables (the names in $signingNames
  below), which are cleared at once, so that no build tool inherits them. The certificate goes into
  a temporary keychain, which is taken out of the user's keychain search list and deleted at the end
  whatever happens, as are the decoded files; what a killed run left behind goes at the start of the
  next one (keychain.ps1).

.PARAMETER Sign
  Sign with the Developer ID Application identity, notarize, staple, and check Gatekeeper's verdict.
#>
param([switch]$Sign)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

if (-not $IsMacOS) { throw 'pack-macos.ps1 builds a macOS app bundle and runs only on macOS' }

. (Join-Path $PSScriptRoot 'environment.ps1')
. (Join-Path $PSScriptRoot 'keychain.ps1')
. (Join-Path $PSScriptRoot 'updater-key.ps1')

$signingNames = 'MACOS_DEVID_APP_CERT_P12_BASE64', 'MACOS_DEVID_CERT_PASSWORD', 'MACOS_SIGN_APP_IDENTITY',
  'MACOS_NOTARY_API_KEY_P8_BASE64', 'MACOS_NOTARY_API_KEY_ID', 'MACOS_NOTARY_API_ISSUER_ID',
  'TAURI_SIGNING_PRIVATE_KEY', 'TAURI_SIGNING_PRIVATE_KEY_PASSWORD'
$target = 'aarch64-apple-darwin'

function Assert-LastExit([string]$What) {
  if ($LASTEXITCODE -ne 0) { throw "$What failed (exit $LASTEXITCODE)" }
}

# The signing variables as a table, taken out of the environment that every child process inherits.
function Read-SigningVariable {
  $values = @{}
  foreach ($name in $signingNames) {
    $values[$name] = [Environment]::GetEnvironmentVariable($name)
    Restore-EnvironmentVariable $name $null
  }
  $missing = @($signingNames | Where-Object { -not $values[$_] })
  if ($missing.Count -gt 0) { throw "-Sign needs these environment variables, which are not set: $($missing -join ', ')" }
  return $values
}

function Select-OnlyPath([string]$What, [object[]]$Found) {
  if ($Found.Count -ne 1) { throw "expected one $What, found $($Found.Count): $($Found -join ', ')" }
  return $Found[0].FullName
}

# PyInstaller signs the libraries it packs as well as the executable: under the hardened runtime
# macOS refuses to load an unpacked library that another team, or nobody, signed.
function Build-Converter {
  try {
    $env:FSLTL_CODESIGN_IDENTITY = if ($Sign) { $secrets.MACOS_SIGN_APP_IDENTITY } else { $null }
    uv run --no-project --python 3.12 python scripts/shipping/build/build_converter.py
    Assert-LastExit 'build_converter.py'
  }
  finally {
    $env:FSLTL_CODESIGN_IDENTITY = $null
  }
}

# Starts from an empty bundle folder, so nothing an earlier build left is picked up as this one's.
function Build-App([string]$WorkDir, [string]$NotaryKey) {
  if (Test-Path -LiteralPath $bundle) { Remove-Item -LiteralPath $bundle -Recurse -Force }
  $options = @('tauri', 'build', '--features', 'vnas', '--target', $target)
  try {
    if ($Sign) {
      $env:APPLE_SIGNING_IDENTITY = $secrets.MACOS_SIGN_APP_IDENTITY
      $env:APPLE_API_ISSUER = $secrets.MACOS_NOTARY_API_ISSUER_ID
      $env:APPLE_API_KEY = $secrets.MACOS_NOTARY_API_KEY_ID
      $env:APPLE_API_KEY_PATH = $NotaryKey
      $env:TAURI_SIGNING_PRIVATE_KEY = $secrets.TAURI_SIGNING_PRIVATE_KEY
      $env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = $secrets.TAURI_SIGNING_PRIVATE_KEY_PASSWORD
    }
    else {
      # A file, since vnas.js joins its arguments into one shell line, which would eat JSON's quotes.
      $config = Join-Path $WorkDir 'unsigned.conf.json'
      [IO.File]::WriteAllText($config, '{"bundle":{"createUpdaterArtifacts":false}}')
      $options += '--config', $config
    }
    # Through pnpm, which puts the tauri command on the PATH.
    pnpm exec node scripts/shipping/build/vnas.js @options
    Assert-LastExit 'tauri build'
  }
  finally {
    foreach ($name in 'APPLE_SIGNING_IDENTITY', 'APPLE_API_ISSUER', 'APPLE_API_KEY', 'APPLE_API_KEY_PATH',
      'TAURI_SIGNING_PRIVATE_KEY', 'TAURI_SIGNING_PRIVATE_KEY_PASSWORD') {
      Restore-EnvironmentVariable $name $null
    }
  }
}

# notarytool's exit status alone does not say the submission was accepted, so its status line is
# checked too; on a rejection Apple's log for the submission is printed.
function Invoke-Notarization([string]$Path, [string]$KeyFile) {
  $name = Split-Path -Leaf $Path
  $auth = @('--key', $KeyFile, '--key-id', $secrets.MACOS_NOTARY_API_KEY_ID, '--issuer', $secrets.MACOS_NOTARY_API_ISSUER_ID)
  $lines = @(xcrun notarytool submit $Path @auth --wait 2>&1 | ForEach-Object { "$_" })
  $exit = $LASTEXITCODE
  $lines
  $text = $lines -join "`n"
  if (($exit -eq 0) -and ($text -match '(?m)^\s*status:\s*Accepted\s*$')) { return }
  if ($text -match '(?m)^\s*id:\s*([0-9a-fA-F-]{36})\s*$') {
    xcrun notarytool log $Matches[1] @auth 2>&1 | ForEach-Object { "$_" }
  }
  throw "notarization of $name was not accepted (notarytool exit $exit)"
}

# Stapling can fail just after an accepted notarization, before Apple's ticket has propagated.
function Invoke-Staple([string]$Path) {
  foreach ($attempt in 1..3) {
    xcrun stapler staple $Path
    if (($LASTEXITCODE -eq 0) -or ($attempt -eq 3)) { break }
    Write-Warning "xcrun stapler staple $(Split-Path -Leaf $Path) failed (exit $LASTEXITCODE), attempt $attempt of 3; retrying in 60 s"
    Start-Sleep -Seconds 60
  }
  Assert-LastExit "xcrun stapler staple $(Split-Path -Leaf $Path)"
}

function Get-BuiltApp {
  return Select-OnlyPath 'built app' @(Get-ChildItem -LiteralPath (Join-Path $bundle 'macos') -Filter '*.app' -Directory)
}

# Tauri tries to staple the app once and only warns when that fails, then packs the disk image and
# the updater archive from the app as it is, so an app without its ticket needs the whole build again.
function Build-StapledApp([string]$WorkDir, [string]$NotaryKey) {
  Build-App $WorkDir $NotaryKey
  $app = Get-BuiltApp
  xcrun stapler validate $app
  if ($LASTEXITCODE -eq 0) { return }
  Write-Warning 'the built app has no notarization ticket stapled to it; building it once more'
  Build-App $WorkDir $NotaryKey
  Assert-Stapled (Get-BuiltApp)
}

function Assert-Stapled([string]$Path) {
  xcrun stapler validate $Path
  Assert-LastExit "xcrun stapler validate $(Split-Path -Leaf $Path)"
}

# Gatekeeper's verdict, printed and required to hold every phrase in $Expect.
function Assert-Assessment([string]$What, [string[]]$Expect, [string[]]$Arguments) {
  $lines = @(spctl @Arguments 2>&1 | ForEach-Object { "$_" })
  $exit = $LASTEXITCODE
  $lines
  if ($exit -ne 0) { throw "spctl refused $What (exit $exit)" }
  $text = $lines -join "`n"
  foreach ($phrase in $Expect) {
    if (-not $text.Contains($phrase)) { throw "spctl's verdict on $What does not say '$phrase'" }
  }
}

function Read-Signature([string]$Path) {
  $text = @(codesign --display --verbose=4 $Path 2>&1 | ForEach-Object { "$_" }) -join "`n"
  Assert-LastExit "codesign --display $(Split-Path -Leaf $Path)"
  if ($text -notmatch '(?m)^TeamIdentifier=(.+)$') { throw "$(Split-Path -Leaf $Path) has no TeamIdentifier in its signature" }
  $team = $Matches[1].Trim()
  return @{ Team = $team; Runtime = $text -match '(?m)^CodeDirectory .*flags=\S*\([^)]*\bruntime\b' }
}

function Assert-SameTeam([string]$App, [string]$Converter, [string]$Dmg) {
  $team = (Read-Signature $App).Team
  # An ad-hoc signature says "not set", which would match another ad-hoc one.
  if ($team -eq 'not set') { throw 'the app is signed by no team' }
  foreach ($path in $Converter, $Dmg) {
    $name = Split-Path -Leaf $path
    codesign --verify --strict --verbose=2 $path
    Assert-LastExit "codesign --verify $name"
    $other = (Read-Signature $path).Team
    if ($other -ne $team) { throw "$name is signed by team $other, the app by $team" }
  }
  if (-not (Read-Signature $Converter).Runtime) { throw 'the converter is signed without the hardened runtime' }
}

function Assert-SignedBuild([string]$App, [string]$Converter, [string]$Dmg) {
  codesign --verify --deep --strict --verbose=2 $App
  Assert-LastExit 'codesign --verify of the app'
  Assert-SameTeam -App $App -Converter $Converter -Dmg $Dmg
  $expected = 'accepted', 'source=Notarized Developer ID'
  Assert-Assessment -What 'the app' -Expect $expected -Arguments @('--assess', '-vvv', '--type', 'execute', $App)
  $imageArguments = '--assess', '-vvv', '--type', 'open', '--context', 'context:primary-signature', $Dmg
  Assert-Assessment -What 'the disk image' -Expect $expected -Arguments $imageArguments
  Assert-Stapled $App
  Assert-Stapled $Dmg
}

function Assert-UpdaterArchive([string]$Archive, [string]$WorkDir) {
  $unpacked = Join-Path $WorkDir 'updater'
  New-Item -ItemType Directory -Path $unpacked | Out-Null
  tar -xzf $Archive -C $unpacked
  Assert-LastExit 'tar (updater archive)'
  Assert-Stapled (Select-OnlyPath 'app in the updater archive' @(Get-ChildItem -LiteralPath $unpacked -Filter '*.app' -Directory))
}

function Copy-Asset([string]$Source, [string]$Name) {
  $destination = Join-Path $release $Name
  Copy-Item -LiteralPath $Source -Destination $destination
  "$((Get-FileHash -LiteralPath $destination -Algorithm SHA256).Hash.ToLowerInvariant())  $destination"
}

$root = (Resolve-Path (Join-Path $PSScriptRoot '../../../..')).Path
$release = Join-Path $root '.tmp/macos-release'
if (Test-Path -LiteralPath $release) { Remove-Item -LiteralPath $release -Recurse -Force }
New-Item -ItemType Directory -Force -Path $release | Out-Null

$secrets = if ($Sign) { Read-SigningVariable } else { $null }
$crate = [IO.Path]::GetFullPath((Join-Path $root '../towercab-3d-vnas'))
if (-not (Test-Path -LiteralPath (Join-Path $crate 'Cargo.toml') -PathType Leaf)) { throw "no vNAS crate at $crate (no Cargo.toml there)" }
$config = Get-Content -LiteralPath (Join-Path $root 'src-tauri/tauri.conf.json') -Raw | ConvertFrom-Json

$temp = [IO.Path]::GetTempPath()
$workDir = Join-Path $temp "towercab-3d-pack-$([guid]::NewGuid().ToString('N'))"
$keychain = $null
$notaryKey = $null
$earlier = @{}
foreach ($name in 'CI', 'TC3D_VNAS_CRATE_PATH', 'TC3D_VNAS_SOURCE') { $earlier[$name] = [Environment]::GetEnvironmentVariable($name) }
Push-Location $root
try {
  # Under CI Tauri leaves out laying out the disk image's window in Finder, which needs a desktop session.
  $env:CI = 'true'
  $env:TC3D_VNAS_CRATE_PATH = $crate
  # vnas.js refuses to run with both of its source variables set.
  $env:TC3D_VNAS_SOURCE = $null

  if ($Sign) { Clear-StaleSigningRun $temp }
  Initialize-PrivateFolder $workDir
  $workDir = Resolve-RealPath $workDir
  if ($Sign) {
    $keychain = Join-Path $workDir $signingKeychainName
    $identity = @{
      P12Base64 = $secrets.MACOS_DEVID_APP_CERT_P12_BASE64
      P12Password = $secrets.MACOS_DEVID_CERT_PASSWORD
      Identity = $secrets.MACOS_SIGN_APP_IDENTITY
    }
    Import-SigningIdentity -WorkDir $workDir @identity
  }

  pnpm install --frozen-lockfile
  Assert-LastExit 'pnpm install'
  pnpm run clean:dist
  Assert-LastExit 'pnpm run clean:dist'
  Build-Converter

  $metadata = cargo metadata --no-deps --format-version 1 --manifest-path src-tauri/Cargo.toml | ConvertFrom-Json
  Assert-LastExit 'cargo metadata'
  $bundle = Join-Path $metadata.target_directory "$target/release/bundle"
  if ($Sign) {
    $notaryKey = Join-Path $workDir $notaryKeyName
    Write-PrivateFile $notaryKey ([Convert]::FromBase64String($secrets.MACOS_NOTARY_API_KEY_P8_BASE64))
    Build-StapledApp $workDir $notaryKey
  }
  else { Build-App $workDir }

  $app = Get-BuiltApp
  $dmg = Select-OnlyPath 'disk image' @(Get-ChildItem -LiteralPath (Join-Path $bundle 'dmg') -Filter '*.dmg' -File)
  $resources = Join-Path $app 'Contents/Resources'
  $converter = Select-OnlyPath 'converter in the app' @(Get-ChildItem -LiteralPath $resources -Filter 'fsltl_converter' -File -Recurse)

  if ($Sign) {
    # Tauri signs the disk image without notarizing it.
    Invoke-Notarization $dmg $notaryKey
    Invoke-Staple $dmg
    Assert-SignedBuild -App $app -Converter $converter -Dmg $dmg
    $archive = Select-OnlyPath 'updater archive' @(Get-ChildItem -LiteralPath (Join-Path $bundle 'macos') -Filter '*.app.tar.gz' -File)
    Assert-UpdaterArchive $archive $workDir
    Assert-UpdaterKeyMatch (Get-Content -LiteralPath "$archive.sig" -Raw) $config.plugins.updater.pubkey
  }

  & $converter --self-test
  Assert-LastExit 'the self-test of the converter inside the app'

  $base = "TowerCab.3D_$($config.version)_aarch64"
  if ($Sign) {
    Copy-Asset $dmg "$base.dmg"
    Copy-Asset $archive "$base.app.tar.gz"
    Copy-Asset "$archive.sig" "$base.app.tar.gz.sig"
  }
  else { Copy-Asset $dmg "$($base)_unsigned.dmg" }
}
finally {
  Pop-Location
  foreach ($name in $earlier.Keys) { Restore-EnvironmentVariable $name $earlier[$name] }
  Clear-SigningKeychain $keychain $workDir
}
