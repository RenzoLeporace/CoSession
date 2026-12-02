param(
  [string]$OutputDirectory = (Join-Path $env:USERPROFILE 'Documents\CoSesionBackups')
)

$ErrorActionPreference = 'Stop'

if (-not $env:COSESION_SUPABASE_DB_URL) {
  throw 'Definí COSESION_SUPABASE_DB_URL con la cadena de conexión del proyecto.'
}
if (-not $env:COSESION_BACKUP_AGE_RECIPIENT) {
  throw 'Definí COSESION_BACKUP_AGE_RECIPIENT con el destinatario público age1...'
}
if (-not (Get-Command supabase -ErrorAction SilentlyContinue)) {
  throw 'Instalá Supabase CLI antes de generar el backup.'
}
if (-not (Get-Command age -ErrorAction SilentlyContinue)) {
  throw 'Instalá age antes de generar el backup cifrado.'
}

New-Item -ItemType Directory -Force -Path $OutputDirectory | Out-Null
$timestamp = [DateTime]::UtcNow.ToString('yyyyMMdd-HHmmss')
$plainDump = Join-Path ([System.IO.Path]::GetTempPath()) "cosesion-$timestamp.sql"
$encryptedDump = Join-Path $OutputDirectory "cosesion-public-$timestamp.sql.age"

try {
  & supabase db dump --db-url $env:COSESION_SUPABASE_DB_URL --schema public --data-only --file $plainDump
  if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $plainDump)) {
    throw 'Supabase CLI no pudo completar el dump.'
  }

  & age --encrypt --recipient $env:COSESION_BACKUP_AGE_RECIPIENT --output $encryptedDump $plainDump
  if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $encryptedDump)) {
    throw 'No se pudo cifrar el backup.'
  }

  $hash = Get-FileHash -Algorithm SHA256 -LiteralPath $encryptedDump
  Write-Output "Backup cifrado: $encryptedDump"
  Write-Output "SHA-256: $($hash.Hash)"
  Write-Output 'Copiá el archivo .age a un destino separado del proyecto.'
}
finally {
  if (Test-Path -LiteralPath $plainDump) { Remove-Item -LiteralPath $plainDump -Force }
}
