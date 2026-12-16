$ErrorActionPreference = 'Stop'

$mysql = 'C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe'
$migration = Join-Path $PSScriptRoot 'migrations\001-portfolio-sessions.sql'
$ca = Join-Path $env:LOCALAPPDATA 'PortfolioBros\MySQL80-Recovery\Data\ca.pem'

if (!(Test-Path $mysql) -or !(Test-Path $migration) -or !(Test-Path $ca)) {
    throw 'MySQL client, session migration, or local MySQL CA certificate is missing.'
}

$sql = Get-Content -Path $migration -Raw
& $mysql --protocol=TCP --host=127.0.0.1 --port=3306 --user=root --password --ssl-mode=VERIFY_CA "--ssl-ca=$ca" --execute=$sql
if ($LASTEXITCODE -ne 0) {
    throw 'Session-store migration failed. No existing portfolio rows were modified.'
}

Write-Output 'Persistent session table and least-privilege app grants are ready.'
