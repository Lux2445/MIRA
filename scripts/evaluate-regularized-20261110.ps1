$ErrorActionPreference='Stop'
Set-Location -LiteralPath 'D:\project ai'
$env:PYTHONUTF8='1'
while(Get-Process -Id 10920 -ErrorAction SilentlyContinue){Start-Sleep -Seconds 5}
$taskStatus=Get-Content 'models/slovo-510-wide-regularized-refit-20261110/status.json' -Raw|ConvertFrom-Json
if($taskStatus.status -ne 'completed'){throw 'Refit did not complete; inspect first'}
& services/ml/.venv/Scripts/python.exe services/ml/evaluate_words.py --model slovo-510-wide-regularized-refit-20261110
if($LASTEXITCODE -ne 0){throw 'Per-word evaluation failed'}
& services/ml/.venv/Scripts/python.exe services/ml/evaluate_regularized_refit_blend.py
if($LASTEXITCODE -ne 0){throw 'Frozen blend evaluation failed'}
