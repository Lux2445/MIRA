$ErrorActionPreference = 'Stop'
$taskRoot = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $taskRoot
$taskLock = [IO.File]::Open((Join-Path $taskRoot '.runtime/camera-pipeline.lock'), 'OpenOrCreate', 'ReadWrite', 'None')
function Write-Stage($stage, $status) {
    @{stage=$stage;status=$status;pid=$PID;updatedAt=[DateTime]::UtcNow.ToString('o')} | ConvertTo-Json | Set-Content -LiteralPath '.runtime/camera-pipeline.json' -Encoding UTF8
}
try {
    $env:PYTHONUTF8='1'
    $dataReady = (Test-Path 'datasets/slovo-camera-509/processed-v5.npz') -and (Test-Path 'datasets/slovo-camera-509/classes.json') -and (Test-Path 'datasets/slovo-camera-509/status.json')
    if ($dataReady) { $dataReady = (Get-Content 'datasets/slovo-camera-509/status.json' -Raw | ConvertFrom-Json).status -eq 'completed' }
    if (-not $dataReady) {
        Write-Stage 'extracting' 'running'
        & services/ml/.venv/Scripts/python.exe -u services/ml/prepare_camera.py --workers 8
        if ($LASTEXITCODE -ne 0) { throw 'Camera extraction failed' }
    }
    if (-not (Test-Path 'models/slovo-camera-509-tcn/config.json')) {
        Write-Stage 'development-training' 'running'
        & .runtime/train-gpu/Scripts/python.exe -u services/ml/training.py --dataset slovo-camera-509 --feature-version 5 --architecture res-tcn --epochs 80 --batch-size 64 --selection accuracy --initialize slovo-509-body-tcn --job-id slovo-camera-509-tcn
        if ($LASTEXITCODE -ne 0) { throw 'Development training failed' }
    }
    if (-not (Test-Path 'models/slovo-camera-509-refit/config.json')) {
        Write-Stage 'final-training' 'running'
        & .runtime/train-gpu/Scripts/python.exe -u services/ml/training.py --refit-from slovo-camera-509-tcn --job-id slovo-camera-509-refit --batch-size 64
        if ($LASTEXITCODE -ne 0) { throw 'Final training failed' }
    }
    Write-Stage 'per-word-evaluation' 'running'
    & services/ml/.venv/Scripts/python.exe -u services/ml/evaluate_words.py --model slovo-camera-509-refit
    if ($LASTEXITCODE -ne 0) { throw 'Per-word evaluation failed' }
    Write-Stage 'awaiting-live-verification' 'completed'
} catch {
    Write-Stage $_.Exception.Message 'failed'
    throw
} finally { $taskLock.Dispose() }
