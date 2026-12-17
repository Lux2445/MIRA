"""Download and extract torso anchors for extra train-only clips, with resumable cache."""
import concurrent.futures,json,time
from pathlib import Path
import prepare_body,prepare_live
from preprocessing import ROOT

def process(entry):
    prepare_body.download(entry)
    return prepare_body.extract(entry[0])

def main():
    target=ROOT/'datasets/pretrain-extra-20261110'
    inventory=json.loads((target/'inventory.json').read_text(encoding='utf-8'))
    ids={r['id'] for r in inventory['samples']}
    entries=list(prepare_live.entries(ids))
    if {e[0] for e in entries}!=ids:raise ValueError('Missing archive entries')
    status=target/'body-status.json'
    completed=0
    with concurrent.futures.ProcessPoolExecutor(max_workers=3,initializer=prepare_body.init_worker) as pool:
        for key in pool.map(process,entries):
            completed+=1
            status.write_text(json.dumps(dict(status='running',completed=completed,total=len(entries),updatedAt=time.time())),encoding='utf-8')
            if completed%50==0: print(completed,len(entries),flush=True)
    status.write_text(json.dumps(dict(status='completed',completed=completed,total=len(entries))),encoding='utf-8')

if __name__=='__main__':main()
