"""Append one learned output row while freezing the existing recognizer.

Selection uses validation only. Report untouched old test clips and two held-out
new recording groups once; never advertise this small test as general accuracy.
"""
import copy
import json
from datetime import datetime, timezone
import numpy as np
import torch
from torch import nn
from architectures import TemporalModel
from preprocessing import ROOT, MODELS, sequence, mirror_sequence

torch.set_num_threads(4)
torch.manual_seed(67)
rng = np.random.default_rng(67)
device = 'cuda' if torch.cuda.is_available() else 'cpu'
source_id = 'slovo-510-pronoun-refit'
job = 'slovo-511-six-seven-frozen'
folder = MODELS / job
folder.mkdir(exist_ok=True)
config = json.loads((MODELS/source_id/'config.json').read_text(encoding='utf-8'))
checkpoint = torch.load(MODELS/source_id/'weights.pt', weights_only=True, map_location='cpu')
model = TemporalModel(510, config['architecture']).to(device).eval()
model.load_state_dict(checkpoint['state_dict'])
linear = copy.deepcopy(model.head[1])
model.head = nn.Identity()
mean = checkpoint['mean'].numpy()
std = checkpoint['std'].numpy()

def embeddings(x):
    rows = []
    with torch.inference_mode():
        for start in range(0, len(x), 128):
            batch = np.clip((x[start:start+128]-mean)/std,-10,10).astype(np.float32)
            rows.append(model(torch.from_numpy(batch).to(device)).cpu())
    return torch.cat(rows).to(device)

d = np.load(ROOT/'datasets/slovo-510/processed-v5.npz')
cache = ROOT/'datasets/six-seven/base-embeddings.pt'
if cache.exists():
    old = torch.load(cache, weights_only=True).to(device)
else:
    print('Embedding existing dataset',len(d['x']),flush=True)
    old = embeddings(d['x'])
    torch.save(old.cpu(),cache)
with torch.no_grad(): old_logits = linear(old)

samples = [json.loads(p.read_text(encoding='utf-8')) for p in sorted((ROOT/'datasets/six-seven').glob('six-seven-*.json'))]
assert len(samples)==9
groups = [{s['performerId'] for s in samples if s['split']==p} for p in ('train','validation','test')]
assert not (groups[0]&groups[1] or groups[0]&groups[2] or groups[1]&groups[2])
positive = []
for sample in samples:
    if sample['split']!='train': continue
    frames = sample['frames']
    for i in range(120):
        length = int(rng.integers(min(16,len(frames)), min(45,len(frames))+1))
        start = int(rng.integers(0,len(frames)-length+1))
        x = sequence(frames[start:start+length] if i else frames,version=5)
        if i%2: x = mirror_sequence(x)
        positive.append(x)
pos = embeddings(np.asarray(positive))
with torch.no_grad(): pos_logits = linear(pos)
val_samples = [s for s in samples if s['split']=='validation']
val_x = [sequence(s['frames'],version=5) for s in val_samples]
for s in val_samples:
    val_x.extend(sequence(s['frames'][i:i+36],version=5) for i in range(0,len(s['frames'])-23,8))
val = embeddings(np.asarray(val_x))
with torch.no_grad(): val_logits=linear(val)
tr = torch.from_numpy(d['splits']=='train').to(device)
va = torch.from_numpy(d['splits']=='validation').to(device)
te = torch.from_numpy(d['splits']=='test').to(device)
head=nn.Linear(256,1).to(device)
with torch.no_grad(): head.weight.zero_();head.bias.fill_(-5)
optimizer=torch.optim.Adam(head.parameters(),lr=.01)
train_old=old[tr].detach()
train_lse=old_logits[tr].logsumexp(1).detach()
pos_lse=pos_logits.logsumexp(1).detach()
history=[]
best=None
for epoch in range(200):
    for _ in range(12):
        neg_idx=torch.randint(len(train_old),(512,),device=device)
        pos_idx=torch.randint(len(pos),(128,),device=device)
        n=head(train_old[neg_idx]).flatten()-train_lse[neg_idx]
        p=head(pos[pos_idx]).flatten()-pos_lse[pos_idx]
        loss=nn.functional.softplus(n).mean()*2+nn.functional.softplus(-p).mean()+.0001*head.weight.square().sum()
        optimizer.zero_grad();loss.backward();optimizer.step()
    with torch.no_grad():
        # Conservative bias: on calibration negatives, at most 0.1% may exceed p=.25.
        delta=head(old[va]).flatten()-old_logits[va].logsumexp(1)
        shift=float(torch.quantile(delta,.999)+np.log(3))
        probs=torch.sigmoid(head(val).flatten()-shift-val_logits.logsumexp(1))
        score=float(probs.min())
        item={'epoch':epoch+1,'validationMinProbability':score,'validationMeanProbability':float(probs.mean()),'biasShift':shift}
        history.append(item)
        if best is None or score>best['score']:
            best={'score':score,'state':copy.deepcopy(head.state_dict()),'shift':shift,'epoch':epoch+1}
    if (epoch+1)%20==0: print(item,flush=True)

head.load_state_dict(best['state'])
with torch.no_grad(): head.bias.sub_(best['shift'])
state=copy.deepcopy(checkpoint['state_dict'])
state['head.1.weight']=torch.cat([state['head.1.weight'],head.weight.detach().cpu()])
state['head.1.bias']=torch.cat([state['head.1.bias'],head.bias.detach().cpu()])
# No original tensor or class row is updated.
for key,value in checkpoint['state_dict'].items():
    assert torch.equal(value,state[key][:510] if key.startswith('head.1.') else state[key])
torch.save({**checkpoint,'state_dict':state},folder/'weights.pt')
with torch.no_grad():
    logits=torch.cat([old_logits[te],head(old[te])],dim=1)
    baseline=old_logits[te].argmax(1).cpu().numpy()
    pred=logits.argmax(1).cpu().numpy()
    truth=d['y'][d['splits']=='test']
    test_samples=[s for s in samples if s['split']=='test']
    new=embeddings(np.asarray([sequence(s['frames'],version=5) for s in test_samples]))
    new_probs=torch.cat([linear(new),head(new)],1).softmax(1)
    new_results=[{'id':s['id'],'predictedIndex':int(p.argmax()),'confidence':float(p[510]),'recognizedAt075':bool(p[510]>=.75)} for s,p in zip(test_samples,new_probs)]
metrics={'accuracy':float((pred==truth).mean()),'baselineAccuracy':float((baseline==truth).mean()),'oldTestSamples':len(truth),'oldPredictionsChanged':int((pred!=baseline).sum()),'newGestureTest':new_results,'newGestureTestCount':len(new_results),'scope':'accuracy is on the original 510-class test set; new gesture separately evaluated on 2 held-out recording groups'}
out={k:v for k,v in config.items() if k not in ['metrics','history','confusionMatrix','active','durationSeconds','refitFrom','developmentValidation','validation','trainingViews']}
out.update(id=job,name='MIRA · 511 жестов · сикс севен',classes=config['classes']+['сикс севен'],metrics=metrics,createdAt=datetime.now(timezone.utc).isoformat(),status='trained',initializedFrom=source_id,dataset='six-seven',trainingMethod='Frozen backbone and original 510 output rows; trained appended linear row; bias calibrated only on validation',selectedEpoch=best['epoch'],newGestureValidation=best['score'],limitations='9 clips, 8 provisionally grouped performers, same room. New gesture test only 2 clips; not proof of general accuracy.')
out.update(validationSelection='Maximum minimum new-gesture validation probability; bias calibrated on old validation negatives',trainingViews=len(positive),landmarkSource='Original Slovo v5 negatives; user clips extracted with browser hand.task and pose.task',license='Inherited Slovo model license; user supplied 67.zip for project training, redistribution rights not established')
(folder/'config.json').write_text(json.dumps(out,ensure_ascii=False,indent=2),encoding='utf-8')
(folder/'training-history.json').write_text(json.dumps(history,indent=2),encoding='utf-8')
(folder/'split.json').write_text(json.dumps({p:[s['id'] for s in samples if s['split']==p] for p in ['train','validation','test']},indent=2),encoding='utf-8')
(folder/'status.json').write_text(json.dumps({'status':'completed','metrics':metrics},ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps(metrics,ensure_ascii=False),flush=True)
