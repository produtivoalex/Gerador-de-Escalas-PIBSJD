Add-Type -AssemblyName System.Drawing

$bmp = New-Object System.Drawing.Bitmap(256, 256)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias

# Fundo carmesim suave
$brushBg = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 185, 28, 28))
$path = New-Object System.Drawing.Drawing2D.GraphicsPath
$r = 44
$path.AddArc(0, 0, $r * 2, $r * 2, 180, 90)
$path.AddArc(256 - $r * 2, 0, $r * 2, $r * 2, 270, 90)
$path.AddArc(256 - $r * 2, 256 - $r * 2, $r * 2, $r * 2, 0, 90)
$path.AddArc(0, 256 - $r * 2, $r * 2, $r * 2, 90, 90)
$path.CloseFigure()
$g.FillPath($brushBg, $path)

# Traço da Igreja em branco puro
$penWhite = New-Object System.Drawing.Pen([System.Drawing.Color]::White, 12)
$penWhite.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
$penWhite.EndCap = [System.Drawing.Drawing2D.LineCap]::Round

# Cruz no topo
$g.DrawLine($penWhite, 128, 42, 128, 98)
$g.DrawLine($penWhite, 106, 60, 150, 60)

# Telhado da Igreja
$p1 = New-Object System.Drawing.Point(128, 98)
$p2 = New-Object System.Drawing.Point(62, 154)
$p3 = New-Object System.Drawing.Point(194, 154)
$penRoof = New-Object System.Drawing.Pen([System.Drawing.Color]::White, 10)
$penRoof.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
$g.DrawPolygon($penRoof, @($p1, $p2, $p3))

# Paredes da Igreja
$penWall = New-Object System.Drawing.Pen([System.Drawing.Color]::White, 10)
$g.DrawLine($penWall, 78, 154, 78, 214)
$g.DrawLine($penWall, 178, 154, 178, 214)
$g.DrawLine($penWall, 72, 214, 184, 214)

# Porta em arco
$doorPath = New-Object System.Drawing.Drawing2D.GraphicsPath
$doorPath.AddArc(112, 172, 32, 32, 180, 180)
$doorPath.AddLine(144, 188, 144, 214)
$doorPath.AddLine(112, 214, 112, 188)
$brushDoor = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 254, 242, 242))
$g.FillPath($brushDoor, $doorPath)

$bmp.Save('build/icon.png', [System.Drawing.Imaging.ImageFormat]::Png)

$hIcon = $bmp.GetHicon()
$icon = [System.Drawing.Icon]::FromHandle($hIcon)
$fileStream = New-Object System.IO.FileStream('build/icon.ico', [System.IO.FileMode]::Create)
$icon.Save($fileStream)
$fileStream.Close()
$g.Dispose()
$bmp.Dispose()
Write-Host "Icons generated successfully in build/"
