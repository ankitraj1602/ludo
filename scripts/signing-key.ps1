# Makes the key that signs the Android app, once, and copies it so that it can
# be pasted into GitHub. You choose the password; nobody else sees it.
#
#   powershell -ExecutionPolicy Bypass -File scripts\signing-key.ps1
#
# Run it again at any time to copy the same key again. It never replaces a key.
param([string]$Folder = (Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'Ludo Baithak signing key'))
$ErrorActionPreference = 'Stop'

$key = Join-Path $Folder 'upload-key.jks'
$secrets = 'https://github.com/ankitraj1602/ludo/settings/secrets/actions/new'

function Read-Password([string]$Prompt) {
  $secure = Read-Host $Prompt -AsSecureString
  [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure))
}

if (-not (Test-Path $key)) {
  $places = @("$env:JAVA_HOME\bin\keytool.exe", 'C:\Program Files\Java\*\bin\keytool.exe', 'C:\Program Files\Android\Android Studio\jbr\bin\keytool.exe')
  $keytool = Get-Item $places -ErrorAction SilentlyContinue | Select-Object -First 1
  if (-not $keytool) { throw 'Java was not found on this computer. It is needed once, to make the key.' }

  $password = Read-Password 'Choose a password (8 or more letters and numbers)'
  if ($password.Length -lt 8) { throw 'That password is too short. Nothing was made. Run this again.' }
  if ($password -cne (Read-Password 'The same password again')) { throw 'The two passwords are different. Nothing was made. Run this again.' }

  New-Item -ItemType Directory -Force $Folder | Out-Null
  $env:LUDO_SIGNING_PASSWORD = $password
  try {
    # The name goes into every copy of the app, so it is the game's and no person's.
    & $keytool.FullName -genkeypair -keystore $key -storetype PKCS12 -alias ludo -keyalg RSA -keysize 4096 -validity 10950 -dname 'CN=Ludo Baithak' '-storepass:env' LUDO_SIGNING_PASSWORD
    if ($LASTEXITCODE -ne 0) { throw 'The key could not be made.' }
  }
  finally { Remove-Item Env:LUDO_SIGNING_PASSWORD }
}

Set-Clipboard ([Convert]::ToBase64String([IO.File]::ReadAllBytes($key)))
Write-Host ''
Write-Host "Your key is here: $key"
Write-Host 'Keep a copy of that file and the password somewhere safe. Never send them to anybody.'
Write-Host ''
Write-Host "The key is also copied. Now open: $secrets"
Write-Host '  1. Name: SIGNING_KEY        Secret: press Ctrl+V          then Add secret'
Write-Host '  2. Name: SIGNING_PASSWORD   Secret: type your password    then Add secret'
