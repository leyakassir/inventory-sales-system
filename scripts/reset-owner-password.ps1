$ErrorActionPreference = 'Stop'
$email = Read-Host 'Owner account email'
$securePassword = Read-Host 'New password (12–128 characters, hidden)' -AsSecureString
$secureConfirm = Read-Host 'Enter the new password again (hidden)' -AsSecureString
$passwordPtr = [IntPtr]::Zero
$confirmPtr = [IntPtr]::Zero

try {
  $passwordPtr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)
  $confirmPtr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureConfirm)
  $password = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($passwordPtr)
  $confirmPassword = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($confirmPtr)

  if ($password -ne $confirmPassword) { throw 'The passwords do not match. Nothing was changed.' }
  if ($password.Length -lt 12 -or $password.Length -gt 128) { throw 'Use a password of 12–128 characters. Nothing was changed.' }

  $env:SITEK_RESET_EMAIL = $email
  $env:SITEK_RESET_PASSWORD = $password
  node --env-file=.env .\scripts\reset-owner-password.mjs
  if ($LASTEXITCODE -ne 0) { throw 'Reset did not complete. See the message above.' }
} finally {
  if ($passwordPtr -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($passwordPtr) }
  if ($confirmPtr -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($confirmPtr) }
  Remove-Item Env:SITEK_RESET_EMAIL, Env:SITEK_RESET_PASSWORD -ErrorAction SilentlyContinue
  Remove-Variable password, confirmPassword, securePassword, secureConfirm -ErrorAction SilentlyContinue
}
