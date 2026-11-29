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

# Explicit per-process settings keep this launcher local and isolated.
$databaseUrl = "sqlite:///$($database.Replace('\', '/'))"
$env:DJANGO_SETTINGS_MODULE = "listacrosseu_backend.settings"
$env:DATABASE_URL = $databaseUrl
$env:DJANGO_SQLITE_PATH = $database.Replace('\', '/')
$env:MEDIA_ROOT = $media
$env:DJANGO_DEBUG = "1"
$env:DJANGO_ALLOWED_HOSTS = "127.0.0.1,localhost"
$env:NEXT_PUBLIC_SITE_URL = "http://localhost:3012"
$env:DJANGO_CSRF_TRUSTED_ORIGINS = "http://localhost:3012,http://127.0.0.1:3012"
$env:STAGING_NOINDEX = "1"

# Local translation QA runs against its staging request ceiling. The platform
# financial budget remains enforced, and production worker authorization stays off.
$env:MICROSITE_TRANSLATION_GENERATION_ENABLED = "1"
$env:MICROSITE_TRANSLATION_WORKER_ENABLED = "1"
$env:MICROSITE_TRANSLATION_AUTOMATIC_WORKER_ENABLED = "1"
$env:MICROSITE_TRANSLATION_CREDITS_ENABLED = "0"
$env:MICROSITE_TRANSLATION_PRODUCTION_WORKER_AUTHORIZED = "0"
$env:TRANSLATION_STAGING_MAX_REQUESTS = "2147483647"

Set-Location -LiteralPath $PSScriptRoot
$worker = $null
$workerStartedByLauncher = $false
$workerStdout = Join-Path $PSScriptRoot ".translation-worker-local-qa.stdout.log"
$workerStderr = Join-Path $PSScriptRoot ".translation-worker-local-qa.stderr.log"
try {
    $workerCommandPattern = "*$manage*run_microsite_translation_worker*"
    $existingWorker = @(Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
        Where-Object { $_.CommandLine -like $workerCommandPattern })
    if ($existingWorker.Count -gt 0) {
        Write-Output "An existing worker for this ListAcrossEU workspace is already running; not starting a duplicate."
    }
    else {
        $worker = Start-Process -FilePath $python -ArgumentList @(
            $manage, "run_microsite_translation_worker", "--continuous",
            "--max-jobs", "10", "--max-runtime-seconds", "900",
            "--poll-seconds", "2", "--idle-timeout-seconds", "30"
        ) -WorkingDirectory $PSScriptRoot -WindowStyle Hidden -PassThru `
          -RedirectStandardOutput $workerStdout -RedirectStandardError $workerStderr
        $workerStartedByLauncher = $true
    }
    & $python $manage runserver 127.0.0.1:9052 --noreload
    exit $LASTEXITCODE
}
finally {
    if ($workerStartedByLauncher -and $worker -and -not $worker.HasExited) {
        Stop-Process -Id $worker.Id -Force -ErrorAction SilentlyContinue
        Wait-Process -Id $worker.Id -Timeout 10 -ErrorAction SilentlyContinue
    }
}
