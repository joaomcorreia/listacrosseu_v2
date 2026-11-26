$ErrorActionPreference = "Stop"

$python = Join-Path $PSScriptRoot ".venv\Scripts\python.exe"
$manage = Join-Path $PSScriptRoot "manage.py"
$database = Join-Path $PSScriptRoot ".codex-recovery-02b-test.sqlite3"
$media = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot "..\media"))

foreach ($path in @($python, $manage, $database, $media)) {
    if (-not (Test-Path -LiteralPath $path)) {
        throw "Required local backend path is missing: $path"
    }
}

# Explicit per-process settings prevent fallback to another workspace or DB.
$databaseUrl = "sqlite:///$($database.Replace('\', '/'))"
$env:DJANGO_SETTINGS_MODULE = "listacrosseu_backend.settings"
$env:DATABASE_URL = $databaseUrl
$env:DJANGO_SQLITE_PATH = $database.Replace('\', '/')
$env:MEDIA_ROOT = $media
$env:DJANGO_DEBUG = "1"
$env:DJANGO_ALLOWED_HOSTS = "127.0.0.1,localhost"
$env:STAGING_NOINDEX = "1"

Set-Location -LiteralPath $PSScriptRoot
& $python $manage runserver 127.0.0.1:9052 --noreload
exit $LASTEXITCODE
