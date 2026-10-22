# Summarise the heartbeat log: per page id, beats, max gap between beats, and lifecycle events.
import json, sys, datetime as d
rows=[json.loads(l) for l in open(sys.argv[1])]
def t(r): return d.datetime.strptime(r['rx'],'%H:%M:%S.%fZ')
by={}
for r in rows: by.setdefault(r['id'],[]).append(r)
for i,rs in by.items():
    beats=[r for r in rs if r['ev']=='beat']; gaps=[(t(b)-t(a)).total_seconds() for a,b in zip(beats,beats[1:])]
    big=[(beats[k]['rx'],round(g,1)) for k,g in enumerate(gaps) if g>5]
    print(f"page {i}: {rs[0]['rx']}..{rs[-1]['rx']} beats={len(beats)} maxgap={max(gaps,default=0):.1f}s gaps>5s={big[:10]}")
    for r in rs:
        if r['ev']!='beat': print('   ',r['rx'],r['ev'],'vis='+r['vis'],'focus='+r['focus'])
