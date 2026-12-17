"""Select frozen development-model blend using validation people only."""
import argparse
import json,itertools
import numpy as np
import torch
from app import load_model
from dataset import load_dataset,split_signers
from preprocessing import ROOT,mirror_sequence

def main():
 torch.set_num_threads(4)
 members=['slovo-510-pronoun-tcn','slovo-510-wide-continue-20261110','slovo-510-wide-mixup-20261110','slovo-510-wide-regularized-20261110']
 parser = argparse.ArgumentParser(description=__doc__)
 parser.add_argument('--members', nargs='+', default=members)
 parser.add_argument('--output', default='ensemble-regularized-validation-20261110.json')
 args = parser.parse_args()
 members = args.members
 if len(set(members)) != len(members) or not 2 <= len(members) <= 5:
  parser.error('Provide two to five distinct models')
 d,labels=load_dataset('slovo-510',5);tr,va,te=split_signers(d,len(labels));x=d['x'][va];y=d['y'][va];outputs=[]
 training_ids = set(d['ids'][tr])
 validation_ids = set(d['ids'][va])
 held_out_users = set(d['users'][va | te])
 for member in members:
  config,model,mean,std=load_model(member);saved=json.loads((ROOT/'models'/member/'split.json').read_text())
  if config['classes'] != labels:
   raise ValueError(f'Class order mismatch for {member}')
  if set(saved['validation']) != validation_ids or not set(saved['train']) <= training_ids:
   raise ValueError(f'Unexpected validation split or training on held-out clips for {member}')
  auxiliary = config.get('auxiliaryDataset')
  if auxiliary:
   with np.load(ROOT / 'datasets' / auxiliary / 'processed-v5.npz') as extra:
    if set(extra['users']) & held_out_users:
     raise ValueError(f'Auxiliary data overlaps held-out performers for {member}')
  views=[]
  for mirrored in (False,True):
   xx=np.asarray([mirror_sequence(v) for v in x]) if mirrored else x
   with torch.inference_mode():
    views.append(np.concatenate([model(torch.from_numpy(((batch-mean)/std).clip(-10,10))).softmax(-1).numpy() for batch in np.array_split(xx,25)]))
  outputs.append(views);print('Evaluated validation',member,flush=True)
 trials=[]
 for mw in (0,.25,.5):
  ps=[(1-mw)*v[0]+mw*v[1] for v in outputs]
  for units in itertools.product(range(5),repeat=len(members)):
   if sum(units)!=4:continue
   weights=np.asarray(units)/4;p=sum(w*v for w,v in zip(weights,ps));pred=p.argmax(1)
   counts=np.bincount(y,minlength=len(labels));correct=np.bincount(y[pred==y],minlength=len(labels))
   trials.append(dict(weights=weights.tolist(),mirrorWeight=mw,accuracy=float((pred==y).mean()),wordsAtLeast80=int(((correct/np.maximum(counts,1))>=.8).sum()),loss=float(-np.log(p[np.arange(len(y)),y].clip(1e-9)).mean())))
 best=max(trials,key=lambda r:(r['wordsAtLeast80'],r['accuracy'],-r['loss']))
 report=dict(members=members,selection='validation words >=80%, then mean accuracy, then cross entropy; no test predictions accessed',best=best,trials=trials,samples=len(y),classes=len(labels))
 best_probs = sum(
  weight * ((1 - best['mirrorWeight']) * original + best['mirrorWeight'] * mirrored)
  for weight, (original, mirrored) in zip(best['weights'], outputs)
 )
 correct = np.bincount(y[best_probs.argmax(1) == y], minlength=len(labels))
 report['words'] = [
  dict(word=word, samples=int(counts[i]), correct=int(correct[i]),
       accuracy=float(correct[i] / counts[i]) if counts[i] else None)
  for i, word in enumerate(labels)
 ]
 (ROOT/'docs'/args.output).write_text(json.dumps(report,indent=2),encoding='utf-8');print(json.dumps(best),flush=True)

if __name__=='__main__':main()
