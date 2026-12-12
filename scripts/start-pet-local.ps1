# Start the Sorow web app against a dedicated, loopback-only PostgreSQL cluster.
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$backend = Join-Path $root 'backend'
$frontend = Join-Path $root 'frontend'
$state = Join-Path $root '.tmp'
$db = Join-Path $state 'moru-local-pg'
$key = Join-Path $state 'moru-local-db.key'
$pg = (Get-Command pg_ctl.exe -ErrorAction SilentlyContinue).Source
if (!$pg) { $pg = Join-Path $env:ProgramFiles 'PostgreSQL\17\bin\pg_ctl.exe' }
if (!(Test-Path -LiteralPath $pg)) { throw 'Install PostgreSQL 17 or add its bin directory to PATH.' }
$bin = Split-Path $pg
New-Item -ItemType Directory -Force -Path $state | Out-Null
if (!(Test-Path -LiteralPath (Join-Path $db 'PG_VERSION'))) {
    if (!(Test-Path -LiteralPath $key)) { [IO.File]::WriteAllText($key, [Guid]::NewGuid().ToString('N')) }
    & (Join-Path $bin 'initdb.exe') -D $db -U moru_local --auth=scram-sha-256 "--pwfile=$key" --encoding=UTF8 --locale=C
    if ($LASTEXITCODE -ne 0) { throw 'Could not initialize the local database.' }
}
if (!(Test-Path -LiteralPath $key)) { throw 'The password file for this local database is missing.' }
& $pg -D $db status *> $null
if ($LASTEXITCODE -ne 0) {
    & $pg -D $db -l (Join-Path $state 'moru-pg.log') -o '-h 127.0.0.1 -p 55432' -w start
    if ($LASTEXITCODE -ne 0) { throw 'Could not start the local database on port 55432.' }
}
$env:DB_URL = 'postgresql://moru_local:' + [IO.File]::ReadAllText($key).Trim() + '@127.0.0.1:55432/postgres'
$env:SERVER_ADDRESS = '127.0.0.1'
$env:SERVER_PORT = '8080'
$env:BACKEND_ORIGIN = 'http://127.0.0.1:8080'
$env:APP_ALLOWED_ORIGINS = 'http://localhost:3000,http://127.0.0.1:3000'
$env:APP_ORIGIN = 'http://localhost:3000'
function Listening([int]$port) {
    return [bool][Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners().Where({ $_.Port -eq $port })
}
if (Listening 8080) { throw 'Port 8080 is in use. Check which backend is running before starting this local database session.' }
# This development cluster may already have the two pet migrations installed
# before upstream claimed V55 and V56. Keep its checksums and history intact.
function Get-LocalPetMigrationLocation {
    $psql = Join-Path $bin 'psql.exe'
    $connection = @('-X', '-w', '-h', '127.0.0.1', '-p', '55432', '-U', 'moru_local', '-d', 'postgres', '-At', '-v', 'ON_ERROR_STOP=1')
    $previousPassword = $env:PGPASSWORD
    try {
        $env:PGPASSWORD = [IO.File]::ReadAllText($key).Trim()
        $history = & $psql @connection -c "SELECT to_regclass('public.flyway_schema_history')"
        if ($LASTEXITCODE -ne 0) { throw 'Cannot inspect local Flyway history.' }
        if (!$history) { return 'classpath:db/migration' }
        $matchesLocal = & $psql @connection -c "SELECT count(*) FROM public.flyway_schema_history WHERE success AND (version, script, checksum) IN (('55', 'V55__pet_pantry_and_cliff_homes.sql', -558253880), ('56', 'V56__pet_first_encounter.sql', 1512425608))"
        if ($LASTEXITCODE -ne 0) { throw 'Cannot identify local pet migrations.' }
        if ($matchesLocal -ne '2') { return 'classpath:db/migration' }
    } finally { $env:PGPASSWORD = $previousPassword }
    # Only this local boot uses the original pet filenames. The two new
    # upstream scripts then run in order immediately before V57.
    $aliases = @{
        'V58__pet_pantry_and_cliff_homes.sql' = 'V55__pet_pantry_and_cliff_homes.sql'
        'V59__pet_first_encounter.sql' = 'V56__pet_first_encounter.sql'
        'V55__masterpiece_reflections.sql' = 'V56.1__masterpiece_reflections.sql'
        'V56__moru_bamu_and_mongul.sql' = 'V56.2__moru_bamu_and_mongul.sql'
    }
    $localSql = Join-Path $state 'moru-local-migrations'
    New-Item -ItemType Directory -Force -Path $localSql | Out-Null
    foreach ($file in Get-ChildItem -LiteralPath (Join-Path $backend 'src/main/resources/db/migration') -File -Filter '*.sql') {
        $name = if ($aliases.ContainsKey($file.Name)) { $aliases[$file.Name] } else { $file.Name }
        Copy-Item -LiteralPath $file.FullName -Destination (Join-Path $localSql $name) -Force
    }
    return 'filesystem:' + $localSql.Replace('\','/')
}
$env:SPRING_FLYWAY_LOCATIONS = Get-LocalPetMigrationLocation
# Relaunch only the preview started for this session, so its API proxy can reach the local backend.
$marker = Join-Path $state 'moru-web-session.json'
if (Test-Path -LiteralPath $marker) {
    $preview = Get-Content -Raw -LiteralPath $marker | ConvertFrom-Json
    $running = Get-Process -Id $preview.id -ErrorAction SilentlyContinue
    if ($running -and $running.ProcessName -eq 'node' -and $running.StartTime.ToUniversalTime().Ticks.ToString() -eq $preview.started) {
        $nextCli = (Join-Path $frontend 'node_modules/next/dist/bin/next').Replace('\','/')
        $command = (Get-CimInstance Win32_Process -Filter ("ProcessId = " + $running.Id)).CommandLine
        if ($command -and $command.Replace('\','/').Contains($nextCli)) {
            & taskkill.exe /PID $running.Id /T /F | Out-Null
            if ($LASTEXITCODE -ne 0) { throw 'Could not restart the session preview.' }
            $running.WaitForExit()
        }
    }
}
if (!(Listening 3000)) {
    Start-Process -WindowStyle Hidden -WorkingDirectory $frontend -FilePath (Get-Command node.exe).Source -ArgumentList @(
        'node_modules/next/dist/bin/next','dev','--webpack','--hostname','127.0.0.1','--port','3000'
    ) -RedirectStandardOutput (Join-Path $state 'moru-web.log') -RedirectStandardError (Join-Path $state 'moru-web-errors.log')
}
Write-Host 'Sorow: http://localhost:3000/  |  API: 127.0.0.1:8080  |  local DB: 127.0.0.1:55432'
Push-Location $backend
try {
    & .\gradlew.bat --console=plain bootRun
    if ($LASTEXITCODE -ne 0) { throw 'The Sorow backend exited with an error.' }
} finally { Pop-Location }
