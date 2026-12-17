"""Build extra train-only v5 features after torso extraction; never change target split."""
import json
import numpy as np
from preprocessing import ROOT,sequence

def main():
    target=ROOT/'datasets/pretrain-extra-20261110'
    status=json.loads((target/'body-status.json').read_text())
    if status['status']!='completed':raise ValueError('Torso extraction must complete first')
    inventory=json.loads((target/'inventory.json').read_text(encoding='utf-8'))
    base=np.load(ROOT/'datasets/slovo-510/processed-v5.npz')
    forbidden=set(base['users'][base['splits']!='train'])
    labels=sorted({r['label'] for r in inventory['samples']})
    x=[];y=[];ids=[];users=[]
    for row in inventory['samples']:
        if row['performer'] in forbidden:raise ValueError('Forbidden performer')
        raw=json.loads((target/f"{row['id']}.json").read_text(encoding='utf-8'))
        anchors=json.loads((ROOT/'datasets/slovo-body'/f"{row['id']}.json").read_text())['anchors']
        frames=raw['frames']
        for i,frame in enumerate(frames):
            fraction=i/max(1,len(frames)-1)
            frame['pose']=next((a['pose'] for a in reversed(anchors) if a['fraction']<=fraction),[])
        features=sequence(frames,version=5)
        if not np.isfinite(features).all():raise ValueError('Nonfinite features')
        x.append(features);y.append(labels.index(row['label']));ids.append(row['id']);users.append(row['performer'])
    if set(ids)&set(base['ids']):raise ValueError('Duplicate target IDs')
    np.savez_compressed(target/'processed-v5.npz',x=np.asarray(x,dtype=np.float32),y=np.asarray(y),ids=np.asarray(ids),users=np.asarray(users))
    (target/'classes.json').write_text(json.dumps(labels,ensure_ascii=False),encoding='utf-8')
    print(json.dumps(dict(samples=len(x),classes=len(labels),featureVersion=5,forbiddenPerformerOverlap=False)),flush=True)

if __name__=='__main__':main()
