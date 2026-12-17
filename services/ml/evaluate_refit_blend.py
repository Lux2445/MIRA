"""Evaluate once the refit blend frozen by development validation."""
import json
import numpy as np
import torch
from app import load_model
from dataset import load_dataset,split_signers
from preprocessing import ROOT,mirror_sequence

def main():
 torch.set_num_threads(4)
 selected=json.loads((ROOT/'docs/ensemble-validation-20261110.json').read_text())
 mapping={'slovo-510-pronoun-tcn':'slovo-510-pronoun-refit','slovo-510-wide-continue-20261110':'slovo-510-wide-refit-20261110','slovo-510-wide-mixup-20261110':'slovo-510-wide-mixup-refit-20261110','slovo-510-wide-auxiliary-20261110':'slovo-510-wide-auxiliary-refit-20261110'}
 d,labels=load_dataset('slovo-510',5);tr,va,te=split_signers(d,len(labels));x=d['x'][te];y=d['y'][te];p=0;members=[];weights=[]
 for dev,w in zip(selected['members'],selected['best']['weights']):
  if not w:continue
  member=mapping[dev];config,model,mean,std=load_model(member);saved=json.loads((ROOT/'models'/member/'split.json').read_text())
  if config['classes']!=labels or set(saved['train'])&set(d['ids'][te]):raise ValueError('Class mismatch or test leakage')
  views=[]
  for mirror in (False,True):
   xx=np.asarray([mirror_sequence(v) for v in x]) if mirror else x
   with torch.inference_mode():views.append(np.concatenate([model(torch.from_numpy(((b-mean)/std).clip(-10,10))).softmax(-1).numpy() for b in np.array_split(xx,22)]))
  mw=selected['best']['mirrorWeight'];p=p+w*((1-mw)*views[0]+mw*views[1]);members.append(member);weights.append(w)
 pred=p.argmax(1);counts=np.bincount(y,minlength=len(labels));correct=np.bincount(y[pred==y],minlength=len(labels));acc=correct/counts
 report=dict(members=members,weights=weights,mirrorWeight=selected['best']['mirrorWeight'],selection=selected['selection'],validation=selected['best'],test=dict(accuracy=float((pred==y).mean()),wordsAtLeast80=int((acc>=.8).sum()),minimumWordAccuracy=float(acc.min()),samples=len(y),classes=len(labels)),caveat='Previously reused test; not new independent acceptance or live camera accuracy.')
 (ROOT/'docs/ensemble-refit-20261110.json').write_text(json.dumps(report,indent=2),encoding='utf-8');print(json.dumps(report),flush=True)

if __name__=='__main__':main()
