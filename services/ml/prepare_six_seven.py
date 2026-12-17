"""Prepare user-supplied 67.zip videos without adding them to unrelated training jobs."""
import json
import shutil
from types import SimpleNamespace
from preprocessing import ROOT
from samples import prepare_sample

target = ROOT / 'datasets/six-seven'
videos = sorted((target / 'videos').glob('*.mp4'))
# Clips 3 and 4 are the same recording subject/session and must stay together.
# Grouping is provisional, based on the supplied clips; no identity is inferred.
groups = [0, 1, 2, 2, 3, 4, 5, 6, 7]
parts = ['train', 'train', 'train', 'train', 'train', 'validation', 'train', 'test', 'test']
manifest = []
for index, (video, group, part) in enumerate(zip(videos, groups, parts)):
    key = f'six-seven-{index + 1:02}'
    upload = ROOT / 'datasets/uploads' / (key + '.mp4')
    upload.parent.mkdir(exist_ok=True, parents=True)
    if not upload.exists(): shutil.copyfile(video, upload)
    out = target / (key + '.json')
    if not out.exists():
        prepare_sample(SimpleNamespace(id=key, filePath=str(upload), label='сикс севен', performerId=f'six-seven-group-{group}'), output_dir=target)
    payload = json.loads(out.read_text(encoding='utf-8'))
    payload.update(split=part, originalFile=video.name, grouping='Provisional recording-subject grouping; clips 03 and 04 kept together')
    out.write_text(json.dumps(payload, ensure_ascii=False), encoding='utf-8')
    manifest.append({k:payload[k] for k in ['id','performerId','split','originalFile','quality']})
    print(key, part, payload['quality'], flush=True)
(target/'manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding='utf-8')
