# Installs the real installer on Windows, opens the app, drives a timer and uninstalls. Run by the build workflow.
$ErrorActionPreference = 'Stop'
$setup = (Get-ChildItem dist/TIMER-EVENTS-Setup-*.exe | Where-Object Name -notlike '*.blockmap')[0].FullName
Start-Process $setup -ArgumentList '/S' -Wait
$key = Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*' | Where-Object DisplayName -like 'TIMER EVENTS*'
if (-not $key) { throw 'not in the list of installed programs (ShowKit would not find it)' }
Write-Host "Installed: $($key.DisplayName) $($key.DisplayVersion)"
$dir = Join-Path $env:LOCALAPPDATA 'Programs'
$exe = (Get-ChildItem $dir -Recurse -Filter TimerEvents.exe)[0].FullName
if (-not (Get-ChildItem (Split-Path $exe) -Recurse -Filter 'nunes-timerevents-*.tgz')) { throw 'Companion module missing' }
if (-not (Get-ChildItem (Split-Path $exe) -Recurse -Filter 'koffi.node' | Where-Object FullName -like '*win32*')) { throw 'NDI bridge missing' }
Start-Process $exe
$s = $null
for ($i = 0; $i -lt 40 -and -not $s; $i++) { Start-Sleep 1; try { $s = Invoke-RestMethod http://127.0.0.1:8140/api/state } catch { } }
if (-not $s) { throw 'the app did not answer' }
Write-Host "Running: $($s.app) $($s.version)"
Invoke-RestMethod 'http://127.0.0.1:8140/api/preset?timer=1&time=5&start=1' | Out-Null
Start-Sleep 3
$t = (Invoke-RestMethod http://127.0.0.1:8140/api/state).timers[0]
Write-Host "Timer: $($t.state) $($t.time)"
if ($t.state -ne 'run' -or $t.seconds -gt 298 -or $t.seconds -lt 290) { throw 'the timer is not counting' }
foreach ($p in 'out/1', 'remote') { if ((Invoke-WebRequest "http://127.0.0.1:8140/$p" -UseBasicParsing).StatusCode -ne 200) { throw $p } }
# without NDI Tools the NDI output must report it and leave everything else running
Invoke-RestMethod 'http://127.0.0.1:8140/api/outputOn?output=2&on=on' | Out-Null
Start-Sleep 2
if ((Invoke-RestMethod http://127.0.0.1:8140/api/state).timers[0].state -ne 'run') { throw 'stopped after turning NDI on' }
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds; $bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
[System.Drawing.Graphics]::FromImage($bmp).CopyFromScreen(0, 0, 0, 0, $bmp.Size); $bmp.Save("$pwd/dist/windows.png")
Get-Process TimerEvents | Stop-Process -Force
Start-Sleep 2
Start-Process (Get-ChildItem (Split-Path $exe) -Filter 'Uninstall*.exe')[0].FullName -ArgumentList '/S' -Wait
Start-Sleep 6
if (Test-Path $exe) { throw 'still there after uninstalling' }
Write-Host 'OK'
