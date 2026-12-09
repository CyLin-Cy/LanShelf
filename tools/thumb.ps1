# thumb.ps1 - generate a JPEG thumbnail with Windows System.Drawing.
# Honours EXIF orientation, never upscales, writes 24bpp JPEG at the requested quality.
param(
  [Parameter(Mandatory = $true)][string]$In,
  [Parameter(Mandatory = $true)][string]$Out,
  [int]$Size = 400,
  [int]$Quality = 82,
  # 透明图片(PNG/GIF/WebP)要铺一层底色:JPEG 没有 alpha.
  # 默认白色,服务端会传页面上卡片的底色(深色主题下白底很扎眼).
  [string]$Bg = 'ffffff'
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

# JPEG 编码器只找一次:GetImageEncoders() 要枚举一遍所有编码器
$script:JpegCodec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() |
  Where-Object { $_.MimeType -eq 'image/jpeg' } | Select-Object -First 1
if (-not $script:JpegCodec) { throw "no JPEG encoder available" }

# "0b0e12" / "#0b0e12" -> Color
function Get-BgColor([string]$hex) {
  $h = ($hex -replace '^#', '').Trim()
  if ($h.Length -ne 6) { return [System.Drawing.Color]::White }
  try {
    return [System.Drawing.Color]::FromArgb(
      255,
      [Convert]::ToInt32($h.Substring(0, 2), 16),
      [Convert]::ToInt32($h.Substring(2, 2), 16),
      [Convert]::ToInt32($h.Substring(4, 2), 16))
  } catch { return [System.Drawing.Color]::White }
}
$bgColor = Get-BgColor $Bg

$img = [System.Drawing.Image]::FromFile($In)
$bmp = $null
try {
  # --- EXIF orientation (0x0112) ---
  $ori = 1
  try {
    if ($img.PropertyIdList -contains 0x0112) {
      $v = $img.GetPropertyItem(0x0112).Value
      if ($v -and $v.Length -ge 1) { $ori = [int]$v[0] }
    }
  } catch { $ori = 1 }

  switch ($ori) {
    2 { $img.RotateFlip([System.Drawing.RotateFlipType]::RotateNoneFlipX) }
    3 { $img.RotateFlip([System.Drawing.RotateFlipType]::Rotate180FlipNone) }
    4 { $img.RotateFlip([System.Drawing.RotateFlipType]::RotateNoneFlipY) }
    5 { $img.RotateFlip([System.Drawing.RotateFlipType]::Rotate90FlipX) }
    6 { $img.RotateFlip([System.Drawing.RotateFlipType]::Rotate90FlipNone) }
    7 { $img.RotateFlip([System.Drawing.RotateFlipType]::Rotate270FlipX) }
    8 { $img.RotateFlip([System.Drawing.RotateFlipType]::Rotate270FlipNone) }
  }

  $w = [int]$img.Width
  $h = [int]$img.Height
  if ($w -lt 1 -or $h -lt 1) { throw "zero-sized image" }

  $scale = [Math]::Min($Size / $w, $Size / $h)
  if ($scale -gt 1) { $scale = 1 }
  $nw = [int][Math]::Max(1, [Math]::Round($w * $scale))
  $nh = [int][Math]::Max(1, [Math]::Round($h * $scale))

  $bmp = New-Object System.Drawing.Bitmap($nw, $nh, [System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
  $bmp.SetResolution(96, 96)

  $g = [System.Drawing.Graphics]::FromImage($bmp)
  try {
    $g.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
    $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $g.Clear($bgColor)
    $g.DrawImage($img, 0, 0, $nw, $nh)
  } finally { $g.Dispose() }

  $ep = New-Object System.Drawing.Imaging.EncoderParameters(1)
  $ep.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter(
    [System.Drawing.Imaging.Encoder]::Quality, [long]$Quality)
  try {
    $bmp.Save($Out, $script:JpegCodec, $ep)
  } catch {
    # 存到一半失败别留个半截文件:server.js 那边虽然也会删临时文件,
    # 但脚本自己收拾干净更保险(比如手动单独调用这个脚本时).
    Remove-Item -LiteralPath $Out -Force -ErrorAction SilentlyContinue
    throw
  } finally { $ep.Dispose() }

  Write-Output "OK ${nw}x${nh} ori=$ori"
}
finally {
  if ($bmp) { $bmp.Dispose() }
  $img.Dispose()
}
