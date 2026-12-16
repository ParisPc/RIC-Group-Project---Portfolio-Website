$ErrorActionPreference = 'Stop'

$mysqlBase = 'C:\Program Files\MySQL\MySQL Server 8.0'
$mysqld = Join-Path $mysqlBase 'bin\mysqld.exe'
$node = 'C:\Program Files\nodejs\node.exe'
$backend = $PSScriptRoot
$schema = Join-Path (Split-Path -Parent $backend) 'Database Complete\portfolio_schema.sql'
$helper = Join-Path $backend 'apply-local-schema.js'
$envFile = Join-Path $backend '.env'
$installRoot = Join-Path $env:LOCALAPPDATA 'PortfolioBros\MySQL80-Recovery'
$dataDir = Join-Path $installRoot 'Data'
$config = Join-Path $installRoot 'my.ini'
$stdout = Join-Path $installRoot 'server.stdout.log'
$stderr = Join-Path $installRoot 'server.stderr.log'
$caFile = Join-Path $dataDir 'ca.pem'

if (!(Test-Path $mysqld) -or !(Test-Path $node) -or !(Test-Path $schema) -or !(Test-Path $helper) -or !(Test-Path $envFile)) {
    throw 'Required MySQL, Node.js, schema, helper, or local environment file is missing.'
}
$mysqlVersion = & $mysqld --version 2>&1 | Out-String
if ($mysqlVersion -notmatch 'Ver 8\.0\.') {
    throw 'The installed MySQL server is not version 8.0.'
}
if (Test-Path $installRoot) {
    throw 'The isolated MySQL 8.0 data path already exists. Refusing to initialize or modify it.'
}
if (!(Select-String -Path (Join-Path $backend '.gitignore') -SimpleMatch '.env' -Quiet)) {
    throw 'Backend/.env is not protected by Backend/.gitignore.'
}
$existingPassword = Get-Content $envFile | Where-Object { $_ -match '^DB_PASSWORD=' } | Select-Object -First 1
if ($existingPassword -and $existingPassword.Substring('DB_PASSWORD='.Length).Trim()) {
    throw 'Backend/.env already contains a database password. Refusing to overwrite it.'
}

$client = New-Object System.Net.Sockets.TcpClient
try {
    $connection = $client.BeginConnect('127.0.0.1', 3306, $null, $null)
    if ($connection.AsyncWaitHandle.WaitOne(1200, $false)) {
        try {
            $client.EndConnect($connection)
            throw 'Port 3306 is already in use. No MySQL files were created.'
        } catch [System.Net.Sockets.SocketException] {
        }
    }
} finally {
    $client.Close()
}

Write-Host 'Create a NEW MySQL root password with at least 16 characters. Do not enter an existing password. Input is hidden and will not be saved in Backend/.env.'
$secureFirst = Read-Host 'New MySQL root password' -AsSecureString
$secureSecond = Read-Host 'Confirm MySQL root password' -AsSecureString
$pointerFirst = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureFirst)
$pointerSecond = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureSecond)
try {
    $rootPassword = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointerFirst)
    $confirmation = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointerSecond)
} finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointerFirst)
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointerSecond)
    $secureFirst.Dispose()
    $secureSecond.Dispose()
}
if ($rootPassword.Length -lt 16) {
    $rootPassword = $null
    $confirmation = $null
    throw 'The new MySQL root password must be at least 16 characters. No database files were created.'
}
if (![string]::Equals($rootPassword, $confirmation, [StringComparison]::Ordinal)) {
    $rootPassword = $null
    $confirmation = $null
    throw 'The two password entries did not match. No database files were created.'
}
$confirmation = $null

New-Item -ItemType Directory -Path $installRoot | Out-Null
New-Item -ItemType Directory -Path $dataDir | Out-Null
$baseForConfig = $mysqlBase.Replace('\', '/')
$dataForConfig = $dataDir.Replace('\', '/')
$configText = @"
[mysqld]
basedir="$baseForConfig/"
datadir="$dataForConfig/"
port=3306
bind-address=127.0.0.1
character-set-server=utf8mb4
"@
[System.IO.File]::WriteAllText($config, $configText, (New-Object System.Text.UTF8Encoding($false)))

$previousErrorActionPreference = $ErrorActionPreference
$ErrorActionPreference = 'Continue'
try {
    $initializationOutput = @(& $mysqld "--defaults-file=$config" --initialize --console 2>&1)
    $initializationExitCode = $LASTEXITCODE
} finally {
    $ErrorActionPreference = $previousErrorActionPreference
}
if ($initializationExitCode -ne 0) {
    $safeDiagnostics = $initializationOutput |
        ForEach-Object { $_.ToString() } |
        Where-Object { $_ -notmatch '(?i)\bpassword\b' } |
        Select-Object -Last 8
    foreach ($diagnostic in $safeDiagnostics) {
        Write-Host ('mysqld: ' + $diagnostic)
    }
    $rootPassword = $null
    throw ('MySQL initialization failed with exit code ' + $initializationExitCode + '. No existing database path was targeted; leave the partial directory untouched.')
}
$requiredData = @('auto.cnf', 'ibdata1', 'mysql')
foreach ($file in $requiredData) {
    if (!(Test-Path (Join-Path $dataDir $file))) {
        $rootPassword = $null
        throw 'MySQL initialization did not produce all expected system files. No schema was applied; leave this partial directory untouched.'
    }
}
$passwordLine = $initializationOutput | ForEach-Object { $_.ToString() } | Where-Object { $_ -match 'temporary password is generated for root@localhost: (.+)$' } | Select-Object -Last 1
if (!$passwordLine) {
    $rootPassword = $null
    throw 'MySQL initialized, but its temporary root password could not be captured. The setup stopped without applying the schema.'
}
$temporaryPassword = [regex]::Match($passwordLine, 'temporary password is generated for root@localhost: (.+)$').Groups[1].Value
$initializationOutput = $null
$passwordLine = $null

$server = Start-Process -FilePath $mysqld -ArgumentList "--defaults-file=$config" -WindowStyle Hidden -RedirectStandardOutput $stdout -RedirectStandardError $stderr -PassThru
$ready = $false
for ($attempt = 0; $attempt -lt 45; $attempt++) {
    Start-Sleep -Seconds 1
    $probe = New-Object System.Net.Sockets.TcpClient
    try {
        $probe.Connect('127.0.0.1', 3306)
        $ready = $true
        break
    } catch {
        if ($server.HasExited) { break }
    } finally {
        $probe.Close()
    }
}
if (!$ready) {
    $rootPassword = $null
    $temporaryPassword = $null
    throw 'The isolated MySQL 8.0 server did not start. No schema was applied.'
}
if (!(Test-Path $caFile)) {
    $rootPassword = $null
    $temporaryPassword = $null
    throw 'MySQL started but did not create its TLS CA certificate. No schema was applied.'
}

$payload = @{
    temporaryPassword = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($temporaryPassword))
    rootPassword = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($rootPassword))
    schemaPath = $schema
    envPath = $envFile
    caPath = $caFile
} | ConvertTo-Json -Compress
$processInfo = New-Object System.Diagnostics.ProcessStartInfo
$processInfo.FileName = $node
$processInfo.Arguments = '"' + $helper + '"'
$processInfo.WorkingDirectory = $backend
$processInfo.UseShellExecute = $false
$processInfo.CreateNoWindow = $true
$processInfo.RedirectStandardInput = $true
$processInfo.RedirectStandardOutput = $true
$processInfo.RedirectStandardError = $true
$helperProcess = New-Object System.Diagnostics.Process
$helperProcess.StartInfo = $processInfo
[void]$helperProcess.Start()
$helperProcess.StandardInput.WriteLine($payload)
$helperProcess.StandardInput.Close()
$helperOutput = $helperProcess.StandardOutput.ReadToEnd()
$helperError = $helperProcess.StandardError.ReadToEnd()
$helperProcess.WaitForExit()
$rootPassword = $null
$temporaryPassword = $null
$payload = $null

if ($helperProcess.ExitCode -ne 0) {
    throw ('Database setup or secure connection verification failed. ' + $helperError.Trim())
}
Write-Output $helperOutput.Trim()
Write-Output 'MySQL 8.0 is running locally on 127.0.0.1:3306.'
