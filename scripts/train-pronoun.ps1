$ErrorActionPreference = 'Stop'
$taskRoot = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $taskRoot
$taskLock = [IO.File]::Open((Join-Path $taskRoot '.runtime/pronoun-pipeline.lock'), 'OpenOrCreate', 'ReadWrite', 'None')
function Write-Stage($stage, $status) {
    @{stage=$stage;status=$status;pid=$PID;updatedAt=[DateTime]::UtcNow.ToString('o')} | ConvertTo-Json | Set-Content '.runtime/pronoun-pipeline.json' -Encoding UTF8
}
try {
    $env:PYTHONUTF8 = '1'
    if (-not (Test-Path 'models/slovo-510-pronoun-tcn/config.json')) {
        Write-Stage 'development-training' 'running'
        & .runtime/train-gpu/Scripts/python.exe -u services/ml/training.py --dataset slovo-510 --feature-version 5 --architecture res-tcn --epochs 40 --batch-size 64 --selection accuracy --initialize slovo-509-body-tcn --job-id slovo-510-pronoun-tcn
        if ($LASTEXITCODE -ne 0) { throw 'Development training failed' }
    }
    if (-not (Test-Path 'models/slovo-510-pronoun-refit/config.json')) {
        Write-Stage 'final-training' 'running'
        & .runtime/train-gpu/Scripts/python.exe -u services/ml/training.py --refit-from slovo-510-pronoun-tcn --job-id slovo-510-pronoun-refit --batch-size 64
        if ($LASTEXITCODE -ne 0) { throw 'Final training failed' }
    }
    Write-Stage 'evaluation' 'running'
    & services/ml/.venv/Scripts/python.exe services/ml/evaluate_words.py --model slovo-510-pronoun-refit
    if ($LASTEXITCODE -ne 0) { throw 'Evaluation failed' }
    Write-Stage 'awaiting-live-verification' 'completed'
} catch {
    Write-Stage $_.Exception.Message 'failed'
    throw
} finally {
    $taskLock.Dispose()
}
