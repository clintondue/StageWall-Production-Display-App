$vs = & "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe" -latest -property installationPath
$h = (Get-ChildItem "${env:ProgramFiles(x86)}\Windows Kits\10\Include" -Recurse -Filter wmcodecdsp.h | Select-Object -Last 1).FullName; $h
$names = Select-String -Path $h -Pattern 'MFPKEY_([A-Za-z0-9_]+)\s*(=|,)' | % { $_.Matches[0].Groups[1].Value } | Sort-Object -Unique; $names -join ' '
$names | % { "{ `"$_`", &MFPKEY_$_ }," } | Set-Content keys.inc
cmd /c "`"$vs\VC\Auxiliary\Build\vcvars64.bat`" >nul && cl /nologo /EHsc /O2 enc.cpp /link ole32.lib oleaut32.lib mfplat.lib mfuuid.lib wmcodecdspuuid.lib strmiids.lib propsys.lib"
New-Item -ItemType Directory -Force out | Out-Null
Get-Content jobs.txt | ? { $_ -match '\S' } | % { $_; $a = $_ -split ' '; & ./enc.exe @a }
Get-ChildItem out | Select-Object Name, Length
exit 0
