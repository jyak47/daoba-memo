param([switch]$SkipBuild)
$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
Push-Location $repoRoot
try {
  if (-not $SkipBuild) {
    & npm.cmd run tauri -- build --no-bundle
    if ($LASTEXITCODE -ne 0) { throw 'Portable application build failed.' }
  }
  $version = (Get-Content -LiteralPath 'package.json' -Raw | ConvertFrom-Json).version
  $outputRoot = Join-Path $repoRoot 'portable-dist'
  $bundle = Join-Path $outputRoot "DaobaMemo-$version-portable"
  New-Item -ItemType Directory -Path (Join-Path $bundle 'Data') -Force | Out-Null
  Copy-Item -LiteralPath 'src-tauri/target/release/checkit.exe' -Destination (Join-Path $bundle '刀疤备忘录.exe') -Force
  Set-Content -LiteralPath (Join-Path $bundle 'portable.flag') -Value '' -Encoding ascii
  @"
刀疤备忘录 $version 便携版
双击“刀疤备忘录.exe”启动。无需安装，使用系统 WebView2。
任务、设置、备份、日志和网页缓存均存放在 Data 文件夹。
移动软件前先退出，再移动整个文件夹。请保留 portable.flag。
"@ | Set-Content -LiteralPath (Join-Path $bundle '使用说明.txt') -Encoding utf8
  $zip = Join-Path $outputRoot "DaobaMemo-$version-portable-x64.zip"
  Compress-Archive -Path $bundle -DestinationPath $zip -Force
  $hash = (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash.ToLowerInvariant()
  "$hash  $(Split-Path -Leaf $zip)" | Set-Content -LiteralPath (Join-Path $outputRoot 'SHA256SUMS.txt') -Encoding ascii
  Write-Output "Portable package: $zip"
} finally { Pop-Location }
