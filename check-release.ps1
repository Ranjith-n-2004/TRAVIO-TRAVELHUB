# Run from PowerShell with the local Vite and Django servers already running.
# The Django test suites use temporary SQLite data. The public smoke test reads local trips.
$ErrorActionPreference = "Stop"
Push-Location $PSScriptRoot
try {
    $python = Join-Path $PSScriptRoot ".venv/Scripts/python.exe"
    & $python -m pip check
    if ($LASTEXITCODE) { throw "Check Python dependencies." }
    & $python backend/manage.py check
    if ($LASTEXITCODE) { throw "Django system checks failed." }
    & $python backend/manage.py makemigrations --check --dry-run --settings=config.test_settings
    if ($LASTEXITCODE) { throw "Model changes need migrations." }
    & $python backend/manage.py migrate --check
    if ($LASTEXITCODE) { throw "Check pending migrations in local MySQL." }
    & $python backend/manage.py test backend accounts.integration operators.integration trips.integration bookings.integration bookings.browser trips.admin_browser --settings=config.test_settings
    if ($LASTEXITCODE) { throw "Backend or browser tests failed." }
    Set-Location frontend
    npm.cmd run build
    if ($LASTEXITCODE) { throw "Frontend build failed." }
    npm.cmd test
    if ($LASTEXITCODE) { throw "Frontend tests failed." }
    Write-Output "Local release checks passed."
} finally {
    Pop-Location
}
