$ErrorActionPreference = 'Stop'
$securePassword = Read-Host 'Enter the new owner password (hidden)' -AsSecureString
$passwordPtr = [IntPtr]::Zero

try {
  $passwordPtr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)
  $password = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($passwordPtr)
  $body = @{ email = 'hasanshibli99@gmail.com'; password = $password } | ConvertTo-Json -Compress

  try {
    $auth = Invoke-RestMethod -Method Post -Uri 'http://localhost:3000/auth/login' -ContentType 'application/json' -Body $body
  } catch {
    if ($_.ErrorDetails.Message) {
      Write-Host "Login API rejected the credentials: $($_.ErrorDetails.Message)" -ForegroundColor Yellow
    } else {
      Write-Host "Could not reach the login API: $($_.Exception.Message)" -ForegroundColor Red
    }
    return
  }

  Write-Host "Login API accepted the credentials for $($auth.user.email)." -ForegroundColor Green
  try {
    Invoke-RestMethod -Method Post -Uri 'http://localhost:3000/auth/logout' -Headers @{ Authorization = "Bearer $($auth.token)" } | Out-Null
    Write-Host 'The temporary test session was signed out.'
  } catch {
    Write-Host 'The login worked, but the temporary test session could not be signed out. Sign out from the app after testing.' -ForegroundColor Yellow
  }
} finally {
  if ($passwordPtr -ne [IntPtr]::Zero) {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($passwordPtr)
  }
  Remove-Variable password, body, auth, securePassword -ErrorAction SilentlyContinue
}
