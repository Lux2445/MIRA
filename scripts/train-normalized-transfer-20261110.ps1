$ErrorActionPreference='Stop'
Set-Location -LiteralPath 'D:\project ai'
$env:PYTHONUTF8='1'
while(Get-Process -Id 10752 -ErrorAction SilentlyContinue){Start-Sleep -Seconds 5}
$taskStatus=Get-Content 'models/slovo-510-wide-auxiliary-scratch-20261110/status.json' -Raw|ConvertFrom-Json
if($taskStatus.status -ne 'completed'){throw 'Scratch training did not complete; inspect before continuing'}
& .runtime/train-gpu/Scripts/python.exe -u services/ml/training.py --dataset slovo-510 --feature-version 5 --architecture res-tcn-wide --epochs 80 --batch-size 64 --selection accuracy --initialize slovo-510-wide-continue-20261110 --learning-rate 0.0001 --auxiliary-dataset pretrain-extra-20261110 --job-id slovo-510-wide-normalized-transfer-20261110
if($LASTEXITCODE -ne 0){throw 'Normalized transfer failed'}
& services/ml/.venv/Scripts/python.exe services/ml/evaluate_validation.py --model slovo-510-wide-normalized-transfer-20261110
