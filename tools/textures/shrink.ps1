# Shrinks big texture downloads (Megascans and the like) for the web game.
#   powershell -File tools/textures/shrink.ps1 <in.jpg|png> <out.jpg> <size> [quality]
# Also prints the picture's mean colour (sRGB 0-255 and linear 0-1), worked out on a 256 px copy.
param([string]$In, [string]$Out, [int]$Size = 2048, [int]$Quality = 88)
Add-Type -AssemblyName System.Drawing
$src = [System.Drawing.Image]::FromFile((Resolve-Path $In))
function Resize-To([System.Drawing.Image]$img, [int]$s) {
  $b = New-Object System.Drawing.Bitmap $s, $s, ([System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
  $g = [System.Drawing.Graphics]::FromImage($b)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
  # tile-safe edges: draw with wrap so the borders blend with the far side, not with black
  $attr = New-Object System.Drawing.Imaging.ImageAttributes
  $attr.SetWrapMode([System.Drawing.Drawing2D.WrapMode]::Tile)
  $g.DrawImage($img, (New-Object System.Drawing.Rectangle 0, 0, $s, $s), 0, 0, $img.Width, $img.Height, [System.Drawing.GraphicsUnit]::Pixel, $attr)
  $g.Dispose()
  return $b
}
$big = Resize-To $src $Size
$enc = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq "image/jpeg" }
$ps = New-Object System.Drawing.Imaging.EncoderParameters 1
$ps.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter ([System.Drawing.Imaging.Encoder]::Quality), ([long]$Quality)
$big.Save($Out, $enc, $ps)
$small = Resize-To $big 256
$rect = New-Object System.Drawing.Rectangle 0, 0, 256, 256
$d = $small.LockBits($rect, [System.Drawing.Imaging.ImageLockMode]::ReadOnly, [System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
$bytes = New-Object byte[] ($d.Stride * 256)
[System.Runtime.InteropServices.Marshal]::Copy($d.Scan0, $bytes, 0, $bytes.Length)
$small.UnlockBits($d)
$s = @(0.0, 0.0, 0.0); $l = @(0.0, 0.0, 0.0)
for ($y = 0; $y -lt 256; $y++) { for ($x = 0; $x -lt 256; $x++) {
  $i = $y * $d.Stride + $x * 3
  for ($c = 0; $c -lt 3; $c++) {
    $v = $bytes[$i + 2 - $c] / 255.0   # BGR in memory
    $s[$c] += $v
    if ($v -le 0.04045) { $l[$c] += $v / 12.92 } else { $l[$c] += [Math]::Pow(($v + 0.055) / 1.055, 2.4) }
  } } }
$n = 65536.0
"{0}: {1}px  mean sRGB {2:N0} {3:N0} {4:N0}  linear {5:N4} {6:N4} {7:N4}" -f (Split-Path $Out -Leaf), $Size, ($s[0]/$n*255), ($s[1]/$n*255), ($s[2]/$n*255), ($l[0]/$n), ($l[1]/$n), ($l[2]/$n)
$src.Dispose(); $big.Dispose(); $small.Dispose()
