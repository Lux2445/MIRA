"""Inventory extra pretraining sequences; exclude all current validation/test people."""
import csv,json
from pathlib import Path
import ijson
import numpy as np
root=Path(__file__).resolve().parents[2]
d=np.load(root/'datasets/slovo-510/processed-v5.npz')
train=set(d['users'][d['splits']=='train']); forbidden=set(d['users'][d['splits']!='train'])
labels=set(json.loads((root/'datasets/slovo-510/classes.json').read_text(encoding='utf-8')))|{'меня'}
rows=list(csv.DictReader((root/'datasets/slovo/annotations.csv').open(encoding='utf-8'),delimiter='\t'))
selected={r['attachment_id']:r for r in rows if r['text'] not in labels and r['user_id'] in train-forbidden}
target=root/'datasets/pretrain-extra-20261110';target.mkdir(exist_ok=True)
accepted=[]
with (root/'datasets/slovo/landmarks.json').open('rb') as stream:
 for key,raw in ijson.kvitems(stream,'',use_float=True):
  if key not in selected: continue
  row=selected[key]
  frames=[{'leftHand':f.get('hand 1',[]),'rightHand':f.get('hand 2',[]),'aspectRatio':float(row['width'])/float(row['height'])} for f in raw]
  if len(frames)<8 or sum(bool(f['leftHand'] or f['rightHand']) for f in frames)<len(frames)*.5:continue
  (target/f'{key}.json').write_text(json.dumps(dict(row=row,frames=frames,split='train'),ensure_ascii=False),encoding='utf-8')
  accepted.append(dict(id=key,label=row['text'],performer=row['user_id']))
report=dict(candidates=len(selected),accepted=len(accepted),classes=len(set(r['label'] for r in accepted)),forbiddenPerformers=sorted(forbidden),samples=accepted,status='completed')
(target/'inventory.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps({k:v for k,v in report.items() if k not in ('samples','forbiddenPerformers')}),flush=True)
