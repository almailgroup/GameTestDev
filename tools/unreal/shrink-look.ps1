# Make 1024-pixel JPEG copies of the mannequin's textures (the "look" export is 2048-pixel PNGs,
# about 5 MB together), for tools/build-mannequin.mjs.
#   .\tools\unreal\shrink-look.ps1 [-Dir <look folder>] [-Size 1024]
param(
  [string]$Dir = "",
  [int]$Size = 1024
)
if (-not $Dir) { $Dir = Join-Path $PSScriptRoot "..\..\unreal-sample\export\look" }
Add-Type -AssemblyName System.Drawing
$jpeg = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq "image/jpeg" }
$quality = New-Object System.Drawing.Imaging.EncoderParameters 1
$quality.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter ([System.Drawing.Imaging.Encoder]::Quality), 92L
$edges = New-Object System.Drawing.Imaging.ImageAttributes
$edges.SetWrapMode([System.Drawing.Drawing2D.WrapMode]::TileFlipXY)
foreach ($name in "T_UEFN_Mannequin_D", "T_UEFN_Mannequin_N") {
  $src = Join-Path $Dir "$name.png"
  if (-not (Test-Path $src)) { Write-Output "no $src"; continue }
  $img = [System.Drawing.Image]::FromFile($src)
  $bmp = New-Object System.Drawing.Bitmap $Size, $Size
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.DrawImage($img, (New-Object System.Drawing.Rectangle 0, 0, $Size, $Size), 0, 0, $img.Width, $img.Height, [System.Drawing.GraphicsUnit]::Pixel, $edges)
  $out = Join-Path $Dir ("{0}_{1}.jpg" -f $name, $Size)
  $bmp.Save($out, $jpeg, $quality)
  $g.Dispose(); $bmp.Dispose(); $img.Dispose()
  Write-Output ("{0}: {1:N0} kB" -f $out, ((Get-Item $out).Length / 1024))
}
