"""Bake a separate, local-only set from the existing motion experiments.

    python scripts/bake-cheers.py <folder of the project that holds experiments/motion-system>

What the page plays, and earlier takes kept for comparing with ?base= (see assets/cheer-motion.js).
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
# The cheer after a song comes from one long take that stands still at first. Only the raise
# and one round of the waving behind it are kept, 60 pictures a second: `loop` is where that
# round begins and ends, in seconds, and `join` how long its end is led back into its beginning.
for key, name, first, begin, end, join in (('ovation', '010-a_in_d2', 444, 564, 804, .12),
                                          ('ovation_one', '010-a_in_s2', 444, 726, 966, .20)):
    _, clip = convert('crw_mot_live_audience_general-' + name)
    cut = lambda row, width: row[width * first:width * (end + 1)]
    clips[key] = {'turns': {joint: cut(row, 4) for joint, row in clip['turns'].items()},
                  'hips': cut(clip['hips'], 3), 'feet': [cut(row, 3) for row in clip['feet']],
                  'sticks': clip['sticks'], 'rate': clip['rate'], 'count': end - first + 1,
                  'beats': (end - first) / clip['rate'],
                  'loop': [(begin - first) / clip['rate'], (end - first) / clip['rate']], 'join': join}
out = root / 'assets/local-cheers'
out.mkdir(exist_ok=True)
fresh = out / 'motions.json.new'
with fresh.open('w') as f:
    json.dump(clips, f, separators=(',', ':'))
os.replace(fresh, out / 'motions.json')
