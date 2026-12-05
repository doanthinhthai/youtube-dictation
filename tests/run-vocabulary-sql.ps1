[CmdletBinding()]
param([string]$Image = 'postgres:18.6', [switch]$Benchmark)

$ErrorActionPreference = 'Stop'
$OutputEncoding = [System.Text.Encoding]::UTF8
$container = 'dicta-vocab-test-' + [guid]::NewGuid().ToString('N')
$repo = Split-Path -Parent $PSScriptRoot
$password = [guid]::NewGuid().ToString('N')
$schemaFiles = @(
    'tests/sql/local-bootstrap.sql',
    'supabase/vocab-rollout-preflight.sql',
    'supabase/online.sql',
    'supabase/auth.sql',
    'supabase/20261125_progress.sql',
    'supabase/20261125_private_lessons.sql',
    'supabase/20261204_vocabulary.sql',
    'supabase/20261204_vocabulary_rollout.sql',
    'supabase/20261204_vocabulary_library.sql',
    'supabase/20261204_vocabulary_review.sql',
    'supabase/20261204_vocabulary_review_snapshot.sql',
    'supabase/20261204_vocabulary_content_patch.sql',
    'supabase/20261204_vocabulary_letter_review.sql'
)
$testFiles = @(
    'tests/sql/progress.sql',
    'tests/sql/private-lessons.sql',
    'tests/sql/vocabulary.sql',
    'tests/sql/vocabulary-rollout.sql',
    'tests/sql/vocabulary-library.sql',
    'tests/sql/vocabulary-review.sql',
    'tests/sql/vocabulary-content-patch.sql',
    'tests/sql/vocabulary-letter-review.sql',
    'tests/sql/vocabulary-acl.sql'
)

function Invoke-TestSql([string]$Database, [string[]]$Files) {
    foreach ($file in $Files) {
        Write-Output $file
        Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $repo $file) |
            docker exec --interactive $container psql -X -q -v ON_ERROR_STOP=1 -U postgres -d $Database
        if ($LASTEXITCODE -ne 0) { throw "SQL thất bại tại $file" }
    }
}

function Assert-MigrationMarkers([string[]]$Applied) {
    $query = (Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $repo 'supabase/vocab-rollout-preflight.sql')).Trim().TrimEnd(';')
    $json = "select row_to_json(preflight) from ($query) preflight;" |
        docker exec --interactive $container psql -X -qAt -v ON_ERROR_STOP=1 -U postgres -d postgres
    if ($LASTEXITCODE -ne 0) { throw 'Preflight SQL failed' }
    $preflight = $json | ConvertFrom-Json -AsHashtable
    $expectedFiles = @($schemaFiles | Select-Object -Skip 2 | ForEach-Object { Split-Path $_ -Leaf })
    if (!$preflight.vocabulary_compatible -or $preflight.migration_checks.Count -ne $expectedFiles.Count -or
        $preflight.all_migrations_present -ne ($Applied.Count -eq $expectedFiles.Count)) {
        throw 'Preflight summary does not match the installed schema'
    }
    foreach ($file in $expectedFiles) {
        if ($preflight.migration_checks[$file] -ne ($file -in $Applied)) {
            throw "Unexpected preflight marker for $file"
        }
    }
    Write-Output "Preflight markers checked: $($Applied.Count)/$($expectedFiles.Count)"
}

docker run --pull=never --detach --rm --name $container --network none -e "POSTGRES_PASSWORD=$password" $Image | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Không mở được Docker hoặc image PostgreSQL chưa có sẵn.' }
try {
    for ($attempt = 0; $attempt -lt 30; $attempt++) {
        docker exec $container pg_isready -q -h 127.0.0.1 -U postgres
        if ($LASTEXITCODE -eq 0) { break }
        Start-Sleep -Seconds 1
    }
    if ($LASTEXITCODE -ne 0) { throw 'PostgreSQL thử nghiệm không khởi động.' }
    Invoke-TestSql -Database 'postgres' -Files $schemaFiles[0]
    Assert-MigrationMarkers -Applied @()
    $applied = @()
    foreach ($file in ($schemaFiles | Select-Object -Skip 2)) {
        Invoke-TestSql -Database 'postgres' -Files $file
        $applied += Split-Path $file -Leaf
        Assert-MigrationMarkers -Applied $applied
    }
    Invoke-TestSql -Database 'postgres' -Files $testFiles
    if ($Benchmark) {
        # Rolling back the suite leaves allocated relation pages. Measure a freshly initialized database.
        docker exec $container createdb -U postgres dicta_benchmark
        if ($LASTEXITCODE -ne 0) { throw 'Không tạo được database benchmark.' }
        Invoke-TestSql -Database 'dicta_benchmark' -Files ($schemaFiles + 'tests/sql/vocabulary-library-benchmark.sql')
    }
}
finally {
    docker stop $container | Out-Null
}
