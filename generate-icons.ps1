Add-Type -AssemblyName System.Drawing

New-Item -ItemType Directory -Force -Path "icons" | Out-Null

foreach ($size in @(16, 48, 128)) {
    $bitmap = [System.Drawing.Bitmap]::new($size, $size)
    $graphics = [System.Drawing.Graphics]::FromImage($bitmap)

    $graphics.SmoothingMode = `
        [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias

    $graphics.Clear(
        [System.Drawing.Color]::FromArgb(22, 163, 74)
    )

    $graphics.ScaleTransform(
        [single]($size / 128.0),
        [single]($size / 128.0)
    )

    $pen = [System.Drawing.Pen]::new(
        [System.Drawing.Color]::White,
        7
    )

    $pen.StartCap = `
        [System.Drawing.Drawing2D.LineCap]::Round

    $pen.EndCap = `
        [System.Drawing.Drawing2D.LineCap]::Round

    $graphics.DrawEllipse($pen, 29, 37, 70, 70)

    $graphics.DrawLine($pen, 64, 72, 64, 49)
    $graphics.DrawLine($pen, 64, 72, 80, 83)
    $graphics.DrawLine($pen, 64, 37, 64, 22)
    $graphics.DrawLine($pen, 53, 22, 75, 22)

    $path = Join-Path `
        (Get-Location) `
        "icons/icon$size.png"

    $bitmap.Save(
        $path,
        [System.Drawing.Imaging.ImageFormat]::Png
    )

    $pen.Dispose()
    $graphics.Dispose()
    $bitmap.Dispose()

    Write-Host "Generated icon$size.png"
}