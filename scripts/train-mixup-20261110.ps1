$ErrorActionPreference='Stop'
Set-Location -LiteralPath 'D:\project ai'
$env:PYTHONUTF8='1'
while(Get-Process -Id 26052 -ErrorAction SilentlyContinue){Start-Sleep -Seconds 5}
$taskStatus=Get-Content 'models/slovo-510-wide-low-lr-20261110/status.json' -Raw|ConvertFrom-Json
if($taskStatus.status -ne 'completed'){throw 'Previous development failed; inspect before next run'}
& .runtime/train-gpu/Scripts/python.exe -u services/ml/training.py --dataset slovo-510 --feature-version 5 --architecture res-tcn-wide --epochs 80 --batch-size 64 --selection accuracy --initialize slovo-510-wide-continue-20261110 --learning-rate 0.0001 --mixup-alpha 0.2 --job-id slovo-510-wide-mixup-20261110
if($LASTEXITCODE -ne 0){throw 'Mixup development failed'}
& services/ml/.venv/Scripts/python.exe services/ml/evaluate_validation.py --model slovo-510-wide-mixup-20261110
