<#
.SYNOPSIS
    Provisions the CAELENS database on a locally installed PostgreSQL server.

.DESCRIPTION
    Finds the newest PostgreSQL installation under "C:\Program Files\PostgreSQL",
    reads the port out of its postgresql.conf, creates the `caelens` role and
    database with the required extensions, and applies the Prisma migrations.

    Credentials:
      * The PostgreSQL SUPERUSER password is taken from $env:PGPASSWORD when
        set, and prompted for otherwise. It is never written to disk.
      * The application role's password is read from .env if one is already
        there; otherwise a random one is generated and written to .env, which
        is git-ignored. No password is ever committed.

.PARAMETER Port
    Override the auto-detected server port.

.PARAMETER SuperUser
    Superuser to connect as. Defaults to "postgres".

.PARAMETER SkipMigrate
    Provision the role and database only; do not run migrations or the seed.

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File infrastructure/scripts/setup-local-db.ps1
#>
[CmdletBinding()]
param(
    [int]$Port = 0,
    [string]$SuperUser = 'postgres',
    [switch]$SkipMigrate
)

$ErrorActionPreference = 'Stop'

$repoRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$sqlFile = Join-Path $repoRoot 'infrastructure\database\local-setup.sql'
$envFile = Join-Path $repoRoot '.env'
$envExample = Join-Path $repoRoot '.env.example'

if (-not (Test-Path $sqlFile)) {
    throw "Cannot find $sqlFile. Run this script from inside the repository."
}

# --- Locate the newest PostgreSQL installation ------------------------------
$pgRoot = 'C:\Program Files\PostgreSQL'
if (-not (Test-Path $pgRoot)) {
    throw "PostgreSQL does not appear to be installed under $pgRoot."
}

$install = Get-ChildItem $pgRoot -Directory |
    Where-Object { $_.Name -match '^\d+$' } |
    Sort-Object { [int]$_.Name } -Descending |
    Select-Object -First 1

if (-not $install) {
    throw "No versioned PostgreSQL directory found under $pgRoot."
}

$psql = Join-Path $install.FullName 'bin\psql.exe'
if (-not (Test-Path $psql)) {
    throw "psql.exe not found at $psql."
}

Write-Host "PostgreSQL $($install.Name) at $($install.FullName)"

# --- Resolve the port -------------------------------------------------------
if ($Port -eq 0) {
    $conf = Join-Path $install.FullName 'data\postgresql.conf'
    if (Test-Path $conf) {
        $match = Select-String -Path $conf -Pattern '^\s*port\s*=\s*(\d+)' | Select-Object -First 1
        if ($match) { $Port = [int]$match.Matches[0].Groups[1].Value }
    }
    if ($Port -eq 0) { $Port = 5432 }
}

Write-Host "Connecting to 127.0.0.1:$Port as $SuperUser"

# --- .env, and the application role's password ------------------------------
if (-not (Test-Path $envFile)) {
    if (-not (Test-Path $envExample)) { throw "Neither .env nor .env.example exists." }
    Copy-Item $envExample $envFile
    Write-Host 'Created .env from .env.example'
}

$envText = Get-Content -Raw $envFile
$placeholders = @('', 'CHANGE_ME', 'changeme', 'your-password-here')

$appPassword = ''
$urlMatch = [regex]::Match($envText, '(?m)^DATABASE_URL\s*=\s*postgresql://[^:]+:([^@]*)@')
if ($urlMatch.Success) { $appPassword = $urlMatch.Groups[1].Value }

if ($placeholders -contains $appPassword) {
    $bytes = [byte[]]::new(24)
    [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    $alphabet = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
    $appPassword = -join ($bytes | ForEach-Object { $alphabet[$_ % $alphabet.Length] })
    Write-Host 'Generated a new password for the caelens role'
}

# Keep .env in step with the detected port and the password in use.
$newUrl = "DATABASE_URL=postgresql://caelens:$appPassword@localhost:$Port/caelens?schema=public"
$envText = [regex]::Replace($envText, '(?m)^DATABASE_URL\s*=.*$', $newUrl)
$envText = [regex]::Replace($envText, '(?m)^POSTGRES_PASSWORD\s*=.*$', "POSTGRES_PASSWORD=$appPassword")
$envText = [regex]::Replace($envText, '(?m)^POSTGRES_PORT\s*=.*$', "POSTGRES_PORT=$Port")
Set-Content -Path $envFile -Value $envText -Encoding utf8 -NoNewline

# --- Superuser password -----------------------------------------------------
# Honour an existing PGPASSWORD so this can run unattended; otherwise prompt,
# and clear afterwards only what we set ourselves.
$ownsPassword = $false

if ([string]::IsNullOrEmpty($env:PGPASSWORD)) {
    $secure = Read-Host -Prompt "PostgreSQL '$SuperUser' password" -AsSecureString
    $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    try {
        $env:PGPASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
        $ownsPassword = $true
    }
    finally {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
    }
}
else {
    Write-Host 'Using the superuser password from $env:PGPASSWORD'
}

try {
    # --- Provision ----------------------------------------------------------
    & $psql --host 127.0.0.1 --port $Port --username $SuperUser --dbname postgres `
        --set ON_ERROR_STOP=1 --variable "app_password=$appPassword" --file $sqlFile
    if ($LASTEXITCODE -ne 0) { throw "psql exited with code $LASTEXITCODE." }

    Write-Host ''
    Write-Host 'Role, database and extensions are in place.' -ForegroundColor Green

    # --- Migrate ------------------------------------------------------------
    if (-not $SkipMigrate) {
        Push-Location $repoRoot
        try {
            Write-Host ''
            Write-Host 'Applying Prisma migrations...'
            pnpm db:migrate:deploy
            if ($LASTEXITCODE -ne 0) { throw "Migrations failed with code $LASTEXITCODE." }

            Write-Host ''
            Write-Host 'Seeding...'
            pnpm db:seed
            if ($LASTEXITCODE -ne 0) { throw "Seed failed with code $LASTEXITCODE." }
        }
        finally {
            Pop-Location
        }
    }

    Write-Host ''
    Write-Host 'Done. Start the apps with: pnpm dev' -ForegroundColor Green
}
finally {
    if ($ownsPassword) {
        Remove-Item Env:\PGPASSWORD -ErrorAction SilentlyContinue
    }
}
