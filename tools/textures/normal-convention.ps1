# Tells whether a normal map is OpenGL (green = +V, up the picture) or DirectX (green = down), by
# comparing its green and red channels with the slopes of the matching height (bump) map.
#   powershell -File tools/textures/normal-convention.ps1 <normal.jpg> <height.jpg>
param([string]$Normal, [string]$Height)
Add-Type -AssemblyName System.Drawing
function Read-Pixels([string]$p) {
  $b = [System.Drawing.Bitmap]::FromFile((Resolve-Path $p))
  $r = New-Object System.Drawing.Rectangle 0, 0, $b.Width, $b.Height
  $d = $b.LockBits($r, [System.Drawing.Imaging.ImageLockMode]::ReadOnly, [System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
  $a = New-Object byte[] ($d.Stride * $b.Height)
  [System.Runtime.InteropServices.Marshal]::Copy($d.Scan0, $a, 0, $a.Length)
  $o = @{ w = $b.Width; h = $b.Height; stride = $d.Stride; px = $a }
  $b.UnlockBits($d); $b.Dispose()
  return $o
}
$n = Read-Pixels $Normal; $h = Read-Pixels $Height
$w = $n.w; $sg = 0.0; $sr = 0.0
for ($y = 1; $y -lt $w - 1; $y++) { for ($x = 1; $x -lt $w - 1; $x++) {
  $i = $y * $n.stride + $x * 3
  $g = $n.px[$i + 1] - 128.0; $r = $n.px[$i + 2] - 128.0
  $down = $h.px[($y + 1) * $h.stride + $x * 3] - [double]$h.px[($y - 1) * $h.stride + $x * 3]   # height change going down the picture
  $right = $h.px[$y * $h.stride + ($x + 1) * 3] - [double]$h.px[$y * $h.stride + ($x - 1) * 3]
  $sg += $g * $down; $sr += $r * $right } }
"green vs slope down the picture: {0:N0}  (positive = OpenGL, negative = DirectX)" -f $sg
"red vs slope to the right: {0:N0}  (should be negative)" -f $sr
