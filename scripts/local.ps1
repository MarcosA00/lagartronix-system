param([string]$Bin='C:/laragon/bin/mysql/mysql-8.4.3-winx64/bin')
$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot/..
$base = Join-Path (Get-Location) '.local'
$data = Join-Path $base 'mysql'
$server = Join-Path $Bin 'mysqld.exe'
$argsDb = @('--no-defaults',"--datadir=$data",'--bind-address=127.0.0.1','--port=33317','--mysqlx=OFF','--innodb-buffer-pool-size=64M')
if (!(Test-Path $data)) {
 if (Test-Path .env) { throw 'Ya existe .env. Configura DATABASE_URL manualmente.' }
 New-Item -ItemType Directory -Force $base | Out-Null
 & $server --no-defaults --initialize-insecure "--datadir=$data" --console
 if ($LASTEXITCODE) {throw 'Error al inicializar MySQL'}
 $root = node -p "require('crypto').randomBytes(32).toString('hex')"
 $db = node -p "require('crypto').randomBytes(32).toString('hex')"
 $password = node -p "require('crypto').randomBytes(18).toString('base64url')"
 $hash = $password | node -e "const c=require('crypto'),s=c.randomBytes(16).toString('hex');console.log(s+':'+c.scryptSync(require('fs').readFileSync(0,'utf8').trim(),s,64).toString('hex'))"
 @"
ALTER USER 'root'@'localhost' IDENTIFIED BY '$root';
CREATE DATABASE critla CHARACTER SET utf8mb4;
CREATE USER 'critla'@'localhost' IDENTIFIED BY '$db';
GRANT ALL ON critla.* TO 'critla'@'localhost';
"@ | Set-Content "$base/init.sql" -Encoding ascii
 "DATABASE_URL=mysql://critla:$db@127.0.0.1:33317/critla`nADMIN_HASH=$hash" | Set-Content .env -Encoding ascii
 $password | Set-Content "$base/clave-juez.txt" -Encoding ascii
}
if (Test-Path "$base/init.sql") { $argsDb += "--init-file=$base/init.sql" }
Start-Process -WindowStyle Hidden -FilePath $server -ArgumentList $argsDb
for($i=0;$i -lt 40;$i++){
 Start-Sleep -Milliseconds 500
 & "$Bin/mysqladmin.exe" --no-defaults -h 127.0.0.1 -P 33317 ping 2>$null
 if (!$LASTEXITCODE) {
 if(Test-Path "$base/init.sql"){Rename-Item "$base/init.sql" 'provisioned.sql'}
 return
 }
}
throw 'Revisa el registro .err en .local/mysql'
