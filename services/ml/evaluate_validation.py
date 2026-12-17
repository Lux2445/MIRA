"""Validation-only diagnostics: never use held-out test rows for experiment selection."""
import argparse
import json
import numpy as np
import torch
from app import load_model
from dataset import load_dataset, split_signers
from preprocessing import ROOT


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--model', required=True)
    args = parser.parse_args()
    torch.set_num_threads(4)
    config, model, mean, std = load_model(args.model)
    if model is None or config.get('refitFrom'):
        raise ValueError('Requires a development single network with untouched validation people')
    data, labels = load_dataset(config['dataset'], config['featureVersion'])
    train, validation, test = split_signers(data, len(labels))
    saved = json.loads((ROOT / 'models' / args.model / 'split.json').read_text())
    if labels != config['classes'] or set(saved['train']) & set(data['ids'][validation]):
        raise ValueError('Class mismatch or validation leakage')
    x, y = data['x'][validation], data['y'][validation]
    predictions = []
    with torch.inference_mode():
        for batch in np.array_split(x, max(1, (len(x) + 127) // 128)):
            predictions.extend(model(torch.from_numpy(((batch-mean)/std).clip(-10,10))).argmax(1).tolist())
    predictions = np.asarray(predictions)
    no_hands = x[:, :, [66,148]].sum((1,2)) == 0
    predictions[no_hands] = -1
    rows = []
    for index, word in enumerate(labels):
        mask = y == index
        errors, counts = np.unique(predictions[mask & (predictions != y)], return_counts=True)
        rows.append(dict(word=word, samples=int(mask.sum()), correct=int((predictions[mask]==index).sum()),
            accuracy=float((predictions[mask]==index).mean()) if mask.any() else None,
            confusedWith=[dict(word=labels[int(e)] if e>=0 else 'NO_HANDS', count=int(c)) for e,c in sorted(zip(errors,counts),key=lambda v:-v[1])[:3]]))
    report = dict(model=args.model, split='validation', samples=len(y), accuracy=float((predictions==y).mean()),
        wordsAtLeast80=sum(r['accuracy'] is not None and r['accuracy']>=.8 for r in rows), totalWords=len(rows), noHands=int(no_hands.sum()), words=rows,
        caveat='Development validation reused for selection; not independent acceptance or live-camera accuracy.')
    dest = ROOT/'docs'/f'{args.model}-validation-words.json'
    dest.write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
    print(json.dumps({k:v for k,v in report.items() if k!='words'},ensure_ascii=False))

if __name__ == '__main__':
    main()
