"""Load every configured model and check finite, normalized inference without changing activation."""
import json
import sys
from pathlib import Path
import numpy as np

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root / 'services/ml'))
from app import load_model, probabilities

results = []
for config_path in sorted((root / 'models').glob('*/config.json')):
    model_id = config_path.parent.name
    try:
        model = load_model(model_id)
        scores = probabilities(model, [{}] * 32)
        assert scores.shape == (len(model[0]['classes']),)
        assert np.isfinite(scores).all() and (scores >= 0).all()
        assert np.isclose(scores.sum(), 1, atol=1e-5)
        results.append({'id': model_id, 'status': 'passed', 'classes': len(scores)})
    except Exception as error:
        results.append({'id': model_id, 'status': 'failed', 'error': str(error)})
    load_model.cache_clear()
output = root / 'output/model-audit.json'
output.parent.mkdir(exist_ok=True)
output.write_text(json.dumps(results, ensure_ascii=False, indent=2), encoding='utf-8')
print(json.dumps({'models': len(results), 'passed': sum(r['status'] == 'passed' for r in results), 'failed': [r for r in results if r['status'] != 'passed']}, ensure_ascii=False))
