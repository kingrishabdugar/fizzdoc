$ErrorActionPreference = 'Stop'
Install-ChocolateyZipPackage -PackageName 'fizzdoc' `
  -Url64bit 'https://github.com/kingrishabdugar/fizzdoc/releases/download/v@VERSION@/fizzdoc-@VERSION@-windows-x64.zip' `
  -Checksum64 '@SHA_WINDOWS_X64@' -ChecksumType64 'sha256' `
  -UnzipLocation (Split-Path -Parent $MyInvocation.MyCommand.Definition)
