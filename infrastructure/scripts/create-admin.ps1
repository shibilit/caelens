<#
.SYNOPSIS
    Creates the administrator login on the live database.

.DESCRIPTION
    Asks for the Neon connection string and a password with hidden input, so
    neither is typed into a command, kept in PowerShell's history or written to
    a file. Only the administrator is created: no demo catalogue.

    An administrator that already exists keeps its password.

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File infrastructure/scripts/create-admin.ps1
#>
$ErrorActionPreference = 'Stop'

function Read-Secret([string]$Prompt) {
    $secure = Read-Host -Prompt $Prompt -AsSecureString
    $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    try { [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer) }
    finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
}

function Stop-With([string]$Message) {
    Write-Host ""
    Write-Host $Message -ForegroundColor Red
    exit 1
}

Write-Host "Create the CAELENS administrator on the LIVE database."
Write-Host "Secrets stay hidden as you paste them. Paste with a right-click."
Write-Host ""

$email = ([string](Read-Host -Prompt 'Your admin email')).Trim()
if ($email -notmatch '^\S+@\S+\.\S+$') { Stop-With 'That is not an email address.' }

$url = (Read-Secret 'Neon connection string').Trim()
if ($url -notmatch '^postgres(ql)?://[^:]+:[^@]+@.+') {
    Stop-With 'That is not a connection string. It starts with postgresql://'
}
if ($url -match ':\*+@') {
    Stop-With 'The password in it is only stars. Use the Copy button in Neon.'
}

$password = Read-Secret 'New admin password (10 characters or more)'
if ($password.Length -lt 10) { Stop-With 'The password needs at least 10 characters.' }
if ($password -cne (Read-Secret 'Type the password again')) { Stop-With 'The passwords differ.' }

# Each is set even though a local .env may hold its own: what is already in the
# environment wins, so the development values cannot reach the live database.
$env:DATABASE_URL = $url
$env:SEED_ADMIN_EMAIL = $email
$env:SEED_ADMIN_PASSWORD = $password
$env:SEED_DEMO_CATALOGUE = 'false'

Push-Location (Join-Path $PSScriptRoot '..\..')
try {
    Write-Host ""
    pnpm db:seed
    if ($LASTEXITCODE -ne 0) { Stop-With 'It did not work. The message above says why.' }
    Write-Host ""
    Write-Host "Done. Sign in at https://caelens.com/admin/login as $email" -ForegroundColor Green
}
finally {
    Remove-Item Env:DATABASE_URL, Env:SEED_ADMIN_EMAIL, Env:SEED_ADMIN_PASSWORD, Env:SEED_DEMO_CATALOGUE -ErrorAction SilentlyContinue
    Pop-Location
}
