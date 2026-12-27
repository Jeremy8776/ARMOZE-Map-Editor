# MapSave PAK Extractor Library
# Function library for PAK extraction and texture conversion.

function Get-PakEntryPaths {
    # Returns every full internal path in a PAK, with forward slashes.
    # The console listing shortens paths to 80 columns, so read the saved JSON
    # report instead. PakInspector writes it to the current directory, named
    # after the PAK, and many PAKs share a name: each call gets its own folder.
    param(
        [object]$Pak,
        [string]$PakInspectorPath
    )
    $reportDir = Join-Path ([System.IO.Path]::GetTempPath()) ("armoze_inspect_" + [guid]::NewGuid().ToString("N"))
    New-Item -ItemType Directory -Force -Path $reportDir | Out-Null
    try {
        Push-Location -LiteralPath $reportDir
        try { & $PakInspectorPath inspect $Pak.FullName -s -q 2>&1 | Out-Null } finally { Pop-Location }
        $report = Get-ChildItem -LiteralPath $reportDir -Filter "*.json" | Select-Object -First 1
        if (-not $report) { return @() }
        # A regex, not ConvertFrom-Json: game PAKs list so many files that
        # Windows PowerShell's JSON parser is slow and has a size limit.
        $json = [System.IO.File]::ReadAllText($report.FullName)
        $paths = foreach ($m in [regex]::Matches($json, '"path":\s*"((?:[^"\\]|\\.)*)"')) {
            [regex]::Unescape($m.Groups[1].Value).Replace("\", "/")
        }
        return @($paths)
    } finally {
        Remove-Item -LiteralPath $reportDir -Recurse -Force -ErrorAction SilentlyContinue
    }
}

function Find-PakEntry {
    # Finds the first PAK that holds exactly this path, ignoring case and
    # slash direction. Returns the path as the PAK spells it.
    param(
        [array]$PakFiles,
        [string]$ResourcePath,
        [string]$PakInspectorPath
    )
    $wanted = $ResourcePath.Trim().Replace("\", "/").TrimStart("/")
    foreach ($pak in $PakFiles) {
        foreach ($entry in (Get-PakEntryPaths -Pak $pak -PakInspectorPath $PakInspectorPath)) {
            if ($entry -ieq $wanted) { return [pscustomobject]@{ Pak = $pak; Path = $entry } }
        }
    }
    return $null
}

function Expand-PakFile {
    # Extracts a single file from a PAK using PakInspector's filtered extraction.
    param(
        [object]$Pak,
        [string]$InternalPath,
        [string]$TempDir,
        [string]$PakInspectorPath
    )
    
    if (Test-Path $TempDir) { Remove-Item $TempDir -Recurse -Force -ErrorAction SilentlyContinue }
    New-Item -ItemType Directory -Force -Path $TempDir | Out-Null
    
    $targetName = [System.IO.Path]::GetFileName($InternalPath)

    $pathCandidates = @(
        $InternalPath,
        $InternalPath.Replace("/", "\"),
        $InternalPath.Replace("\", "/")
    ) | Where-Object { -not [string]::IsNullOrWhiteSpace($_) } | Select-Object -Unique

    foreach ($candidate in $pathCandidates) {
        & $PakInspectorPath extract $Pak.FullName $TempDir -f $candidate 2>&1 | Out-Null
        $found = Get-ChildItem $TempDir -Recurse -Filter $targetName -ErrorAction SilentlyContinue
        if ($found -and $found.Count -gt 0) {
            return $found
        }

        & $PakInspectorPath extract $Pak.FullName $TempDir -f $candidate -r 2>&1 | Out-Null
        $found = Get-ChildItem $TempDir -Recurse -Filter $targetName -ErrorAction SilentlyContinue
        if ($found -and $found.Count -gt 0) {
            return $found
        }
    }

    Write-Host "  Filtered extract failed for: $InternalPath" -ForegroundColor Red
    return @()
}

function Expand-FullPak {
    param(
        [object]$Pak,
        [string]$TempDir,
        [string]$PakInspectorPath
    )
    if (Test-Path $TempDir) { Remove-Item $TempDir -Recurse -Force -ErrorAction SilentlyContinue }
    New-Item -ItemType Directory -Force -Path $TempDir | Out-Null
    & $PakInspectorPath extract $Pak.FullName $TempDir 2>&1 | Out-Null
}

function Get-EddsFormatChoice {
    Write-Host ""
    Write-Host "  Convert .edds to:" -ForegroundColor Cyan
    Write-Host "  [1] PNG  (recommended)"
    Write-Host "  [2] TIF"
    Write-Host "  [3] DDS"
    Write-Host "  [4] Raw  (no conversion)"
    $choice = Read-Host "Choose [default: 1]"
    switch ($choice) {
        "2" { return "tif" }
        "3" { return "dds" }
        "4" { return "raw" }
        default { return "png" }
    }
}

function Convert-EddsToImage {
    param(
        [string]$EddsFilePath,
        [string]$Edds2ImagePath,
        [string]$PreferredFormat = "png"
    )
    if ($PreferredFormat -eq "raw") { return $EddsFilePath }
    
    # Convert in a folder of its own. Searching the shared folder returned the
    # first image found there, which belonged to a different texture.
    $name = [System.IO.Path]::GetFileName($EddsFilePath)
    $workDir = Join-Path ([System.IO.Path]::GetDirectoryName($EddsFilePath)) ("_convert_" + [guid]::NewGuid().ToString("N"))
    New-Item -ItemType Directory -Force -Path $workDir | Out-Null
    $workFile = Join-Path $workDir $name
    Copy-Item -LiteralPath $EddsFilePath -Destination $workFile

    Push-Location -LiteralPath $workDir
    try { & $Edds2ImagePath $name 2>&1 | Out-Null } finally { Pop-Location }
    Remove-Item -LiteralPath $workFile -Force -ErrorAction SilentlyContinue

    $images = @(Get-ChildItem -LiteralPath $workDir -Recurse -File | Where-Object { $_.Extension -match "\.(png|tif|dds|tga|jpg)$" })
    $match = $images | Where-Object { $_.Extension -eq ".$PreferredFormat" } | Select-Object -First 1
    if (-not $match) { $match = $images | Select-Object -First 1 }
    if ($match) { return $match.FullName }
    return $null
}

function Save-ToOutput {
    param(
        [string]$SourcePath,
        [string]$DesiredName,
        [string]$OutputDir
    )
    $ext = [System.IO.Path]::GetExtension($SourcePath)
    $finalOutput = Join-Path $OutputDir "$DesiredName$ext"
    $counter = 1
    while (Test-Path $finalOutput) {
        $finalOutput = Join-Path $OutputDir "${DesiredName}_${counter}$ext"
        $counter++
    }
    Copy-Item $SourcePath $finalOutput -Recurse -Force
    return $finalOutput
}

function Invoke-ExtractedFileProcess {
    param(
        [string]$FilePath,
        [string]$OutputDir,
        [string]$Edds2ImagePath,
        [string]$EddsFormat = "png"
    )
    if ((Get-Item $FilePath) -is [System.IO.DirectoryInfo]) {
        $dirName = Split-Path $FilePath -Leaf
        $finalTargetDir = Join-Path $OutputDir $dirName
        New-Item -ItemType Directory -Force -Path $finalTargetDir | Out-Null
        
        # List first: converting adds files to the folder being walked.
        @(Get-ChildItem $FilePath -Recurse -File) | ForEach-Object {
            $childBase = [System.IO.Path]::GetFileNameWithoutExtension($_.FullName)
            if ($_.Extension.ToLower() -eq ".edds") {
                $img = Convert-EddsToImage -EddsFilePath $_.FullName -Edds2ImagePath $Edds2ImagePath -PreferredFormat $EddsFormat
                if ($img) { Save-ToOutput -SourcePath $img -DesiredName $childBase -OutputDir $finalTargetDir | Out-Null }
            } else {
                Save-ToOutput -SourcePath $_.FullName -DesiredName $childBase -OutputDir $finalTargetDir | Out-Null
            }
        }
        return $finalTargetDir
    }
    
    $baseName = [System.IO.Path]::GetFileNameWithoutExtension($FilePath)
    if ([System.IO.Path]::GetExtension($FilePath).ToLower() -eq ".edds") {
        $imagePath = Convert-EddsToImage -EddsFilePath $FilePath -Edds2ImagePath $Edds2ImagePath -PreferredFormat $EddsFormat
        if ($imagePath) {
            return Save-ToOutput -SourcePath $imagePath -DesiredName $baseName -OutputDir $OutputDir
        }
        return $null
    }
    return Save-ToOutput -SourcePath $FilePath -DesiredName $baseName -OutputDir $OutputDir
}

function Invoke-SearchMode {
    param(
        [array]$PakFiles,
        [string]$TempDir,
        [string]$OutputDir,
        [string]$PakInspectorPath,
        [string]$Edds2ImagePath
    )
    
    $searchTerm = Read-Host "Search term (e.g. 'M4A1', 'Arland', 'Tree', '.smap')"
    if ([string]::IsNullOrWhiteSpace($searchTerm)) { return }
    
    $searchPattern = [regex]::Escape($searchTerm)
    Write-Host "Scanning PAK files for '$searchTerm'..." -ForegroundColor Yellow
    
    $allMatches = @()
    foreach ($pak in $PakFiles) {
        $inspectOutput = & $PakInspectorPath inspect $pak.FullName 2>&1
        if ($inspectOutput -match $searchPattern) {
            foreach ($line in ($inspectOutput -split "`r`n")) {
                if ($line -match $searchPattern -and $line -notmatch "^\.\.\.") {
                    $cleanPath = $line.Trim()
                    if ($cleanPath.Contains("  ")) { $cleanPath = ($cleanPath -split '\s+')[0] }
                    $allMatches += [PSCustomObject]@{ Pak = $pak; Path = $cleanPath; FileName = [System.IO.Path]::GetFileName($cleanPath) }
                }
            }
        }
    }
    
    if ($allMatches.Count -eq 0) { Write-Host "No matches found." -ForegroundColor Red; return }
    
    $selection = 1
    if ($allMatches.Count -gt 1) {
        $uniqueMatches = $allMatches | Sort-Object Path -Unique
        Write-Host "Found $($uniqueMatches.Count) matches:" -ForegroundColor Cyan
        for ($i=0; $i -lt $uniqueMatches.Count; $i++) { Write-Host "  [$($i+1)] $($uniqueMatches[$i].Path)" }
        $selection = Read-Host "Select (1-$($uniqueMatches.Count))"
    }
    
    $sel = if ($allMatches.Count -eq 1) { $allMatches[0] } else { $uniqueMatches[$selection-1] }
    $foundPath = $sel.Path
    
    $eddsFormat = if ([System.IO.Path]::GetExtension($foundPath).ToLower() -eq ".edds") { Get-EddsFormatChoice } else { "png" }
    
    Write-Host "Extracting..." -ForegroundColor Yellow
    $extracted = Expand-PakFile -Pak $sel.Pak -InternalPath $foundPath -TempDir $TempDir -PakInspectorPath $PakInspectorPath
    if (-not $extracted) { Write-Host "Extraction failed." -ForegroundColor Red; return }
    
    $result = Invoke-ExtractedFileProcess -FilePath $extracted[0].FullName -OutputDir $OutputDir -Edds2ImagePath $Edds2ImagePath -EddsFormat $eddsFormat
    if ($result) { Write-Host "SUCCESS! -> $result" -ForegroundColor Green }
}

function Invoke-BulkExtractCore {
    param(
        [array]$PakFiles,
        [string]$TempDir,
        [string]$OutputDir,
        [string]$PakInspectorPath,
        [string]$Edds2ImagePath,
        [string]$ExtensionFilter,
        [bool]$ConvertEdds,
        [string]$EddsFormat
    )

    $totalProcessed = 0
    $totalFailed = 0
    foreach ($pak in $PakFiles) {
        Write-Host "Extracting: $($pak.Name)..." -ForegroundColor Cyan
        Expand-FullPak -Pak $pak -TempDir $TempDir -PakInspectorPath $PakInspectorPath
        $files = if ($ExtensionFilter) { Get-ChildItem $TempDir -Recurse -Filter "*$ExtensionFilter" } else { Get-ChildItem $TempDir -Recurse -File }

        $current = 0
        foreach ($file in $files) {
            $current++; $pct = [math]::Round(($current / $files.Count) * 100)
            Write-Host "`r  Processing: $current/$($files.Count) ($pct%)" -NoNewline -ForegroundColor DarkGray

            if ($file.Extension.ToLower() -eq ".edds" -and $ConvertEdds) {
                $img = Convert-EddsToImage -EddsFilePath $file.FullName -Edds2ImagePath $Edds2ImagePath -PreferredFormat $EddsFormat
                if ($img) { Save-ToOutput -SourcePath $img -DesiredName ([System.IO.Path]::GetFileNameWithoutExtension($file.Name)) -OutputDir $OutputDir | Out-Null; $totalProcessed++ }
                else { $totalFailed++ }
            } else {
                Save-ToOutput -SourcePath $file.FullName -DesiredName ([System.IO.Path]::GetFileNameWithoutExtension($file.Name)) -OutputDir $OutputDir | Out-Null; $totalProcessed++
            }
        }
        Write-Host ""
    }

    # Empty results must not report success: the caller (and the app UI)
    # treats a 0 exit as "Done".
    if ($totalProcessed -eq 0) {
        Write-Host "No files matched" -NoNewline
        if ($ExtensionFilter) { Write-Host " filter '$ExtensionFilter'" -NoNewline }
        Write-Host " in any PAK." -ForegroundColor Red
        return 2
    }
    if ($totalFailed -gt 0) {
        Write-Host "Done with errors: processed $totalProcessed, failed $totalFailed." -ForegroundColor Yellow
        return 3
    }
    Write-Host "Done! Processed: $totalProcessed" -ForegroundColor Green
    return 0
}

Export-ModuleMember -Function Get-PakEntryPaths, Find-PakEntry, Expand-PakFile, Expand-FullPak, Get-EddsFormatChoice, Convert-EddsToImage, Save-ToOutput, Invoke-ExtractedFileProcess, Invoke-SearchMode, Invoke-BulkExtractCore
