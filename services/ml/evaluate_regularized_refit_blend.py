"""Evaluate once the refit blend frozen by development validation."""
import argparse
import json
import numpy as np
import torch
from app import load_model
from dataset import load_dataset,split_signers
from preprocessing import ROOT,mirror_sequence

def main():
 torch.set_num_threads(4)
 parser = argparse.ArgumentParser(description=__doc__)
 parser.add_argument('--selection', default='ensemble-regularized-validation-20261110.json')
 parser.add_argument('--output', default='ensemble-regularized-refit-20261110.json')
 args = parser.parse_args()
 selected=json.loads((ROOT/'docs'/args.selection).read_text(encoding='utf-8'))
 mapping={'slovo-510-pronoun-tcn':'slovo-510-pronoun-refit','slovo-510-wide-continue-20261110':'slovo-510-wide-refit-20261110','slovo-510-wide-mixup-20261110':'slovo-510-wide-mixup-refit-20261110','slovo-510-wide-regularized-20261110':'slovo-510-wide-regularized-refit-20261110'}
 mapping['slovo-510-wide-regularized-seed137-20261112'] = 'slovo-510-wide-regularized-seed137-refit-20261112'
 mapping['slovo-510-res-tcn-regularized-20261112'] = 'slovo-510-res-tcn-regularized-refit-20261112'
 mapping['slovo-510-hybrid-regularized-20261112'] = 'slovo-510-hybrid-regularized-refit-20261112'
 d,labels=load_dataset('slovo-510',5);tr,va,te=split_signers(d,len(labels));x=d['x'][te];y=d['y'][te];p=0;members=[];weights=[]
 test_ids = set(d['ids'][te])
 test_users = set(d['users'][te])
 allowed_train_ids = set(d['ids'][~np.isin(d['users'], list(test_users))])
 for dev,w in zip(selected['members'],selected['best']['weights']):
  if not w:continue
  member=mapping[dev];config,model,mean,std=load_model(member);saved=json.loads((ROOT/'models'/member/'split.json').read_text())
  if config['classes'] != labels:
   raise ValueError(f'Class order mismatch for {member}')
  if set(saved['test']) != test_ids or not set(saved['train']) <= allowed_train_ids:
   raise ValueError(f'Unexpected test split or training on held-out performers for {member}')
  auxiliary = config.get('auxiliaryDataset')
  if auxiliary:
   with np.load(ROOT / 'datasets' / auxiliary / 'processed-v5.npz') as extra:
    if set(extra['users']) & test_users or set(extra['ids']) & test_ids:
     raise ValueError(f'Auxiliary data overlaps held-out performers or clips for {member}')
  views=[]
  for mirror in (False,True):
   xx=np.asarray([mirror_sequence(v) for v in x]) if mirror else x
   with torch.inference_mode():views.append(np.concatenate([model(torch.from_numpy(((b-mean)/std).clip(-10,10))).softmax(-1).numpy() for b in np.array_split(xx,22)]))
  mw=selected['best']['mirrorWeight'];p=p+w*((1-mw)*views[0]+mw*views[1]);members.append(member);weights.append(w)
 p[x[:, :, [66,148]].sum((1,2)) == 0] = 0
 pred=np.where(p.sum(1) > 0, p.argmax(1), -1);counts=np.bincount(y,minlength=len(labels));correct=np.bincount(y[pred==y],minlength=len(labels));acc=correct/counts
 report=dict(members=members,weights=weights,mirrorWeight=selected['best']['mirrorWeight'],selection=selected['selection'],validation=selected['best'],test=dict(accuracy=float((pred==y).mean()),wordsAtLeast80=int((acc>=.8).sum()),minimumWordAccuracy=float(acc.min()),samples=len(y),classes=len(labels)),caveat='Previously reused test; not new independent acceptance or live camera accuracy.')
 report['words'] = [
  dict(word=word, samples=int(counts[i]), correct=int(correct[i]), accuracy=float(acc[i]) if counts[i] else None)
  for i, word in enumerate(labels)
 ]
 (ROOT/'docs'/args.output).write_text(json.dumps(report,indent=2),encoding='utf-8');print(json.dumps({k:v for k,v in report.items() if k!='words'}),flush=True)

if __name__=='__main__':main()
