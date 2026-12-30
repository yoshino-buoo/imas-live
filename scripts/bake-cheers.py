"""Bake a separate, local-only set from the existing motion experiments.

    python scripts/bake-cheers.py <folder of the project that holds experiments/motion-system>

The first five are what the page plays. The others are further takes of the same audience,
kept for comparing with ?base= (see assets/cheer-motion.js).
"""
import json
import os
import runpy
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[1]
source = Path(sys.argv[1]).resolve()
convert = runpy.run_path(str(source / 'experiments/motion-system/tools/gakumas-clips.py'))['convert']
TAKES = dict(quick='001-a_lp_d1', strike='000-b_lp_d1', hop='007-a_lp_d1',
             single='002-a_lp_s1', double='002-a_lp_d1',
             strike_a1='000-a_lp_d1', quick_2='001-a_lp_d2')
clips = {}
for key, name in TAKES.items():
    _, clip = convert('crw_mot_live_audience_general-' + name)
    clips[key] = {k: clip[k] for k in ('turns', 'hips', 'feet', 'sticks', 'rate', 'count', 'beats')}
out = root / 'assets/local-cheers'
out.mkdir(exist_ok=True)
fresh = out / 'motions.json.new'
with fresh.open('w') as f:
    json.dump(clips, f, separators=(',', ':'))
os.replace(fresh, out / 'motions.json')
