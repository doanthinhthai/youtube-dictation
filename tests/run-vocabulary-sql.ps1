[CmdletBinding()]
param([string]$Image = 'postgres:18.6', [switch]$Benchmark)

$ErrorActionPreference = 'Stop'
$OutputEncoding = [System.Text.Encoding]::UTF8
$container = 'dicta-vocab-test-' + [guid]::NewGuid().ToString('N')
$repo = Split-Path -Parent $PSScriptRoot
$password = [guid]::NewGuid().ToString('N')
$sqlFiles = @(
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
    'tests/sql/progress.sql',
    'tests/sql/private-lessons.sql',
    'tests/sql/vocabulary.sql',
    'tests/sql/vocabulary-rollout.sql',
    'tests/sql/vocabulary-library.sql',
    'tests/sql/vocabulary-review.sql',
    'tests/sql/vocabulary-content-patch.sql'
)
if ($Benchmark) { $sqlFiles += 'tests/sql/vocabulary-library-benchmark.sql' }

docker run --pull=never --detach --rm --name $container --network none -e "POSTGRES_PASSWORD=$password" $Image | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Không mở được Docker hoặc image PostgreSQL chưa có sẵn.' }
try {
    for ($attempt = 0; $attempt -lt 30; $attempt++) {
        docker exec $container pg_isready -q -h 127.0.0.1 -U postgres
        if ($LASTEXITCODE -eq 0) { break }
        Start-Sleep -Seconds 1
    }
    if ($LASTEXITCODE -ne 0) { throw 'PostgreSQL thử nghiệm không khởi động.' }
    foreach ($file in $sqlFiles) {
        Write-Output $file
        Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $repo $file) |
            docker exec --interactive $container psql -X -q -v ON_ERROR_STOP=1 -U postgres
        if ($LASTEXITCODE -ne 0) { throw "SQL thất bại tại $file" }
    }
}
finally {
    docker stop $container | Out-Null
}
