$ErrorActionPreference='Stop'
Set-Location -LiteralPath 'D:\project ai'
$env:PYTHONUTF8='1'
while(Get-Process -Id 25244 -ErrorAction SilentlyContinue){Start-Sleep -Seconds 5}
$taskStatus=Get-Content 'models/slovo-510-wide-normalized-transfer-20261110/status.json' -Raw|ConvertFrom-Json
if($taskStatus.status -ne 'completed'){throw 'Previous experiment failed; inspect first'}
& .runtime/train-gpu/Scripts/python.exe -u services/ml/training.py --dataset slovo-510 --feature-version 5 --architecture hybrid-tcn-gru --epochs 100 --batch-size 64 --selection accuracy --learning-rate 0.001 --auxiliary-dataset pretrain-extra-20261110 --job-id slovo-510-hybrid-auxiliary-20261110
if($LASTEXITCODE -ne 0){throw 'Hybrid training failed'}
& services/ml/.venv/Scripts/python.exe services/ml/evaluate_validation.py --model slovo-510-hybrid-auxiliary-20261110
