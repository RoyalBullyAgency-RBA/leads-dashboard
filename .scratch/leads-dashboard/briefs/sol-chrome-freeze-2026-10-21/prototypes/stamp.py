import sys, time
t0 = time.time()
for l in sys.stdin: print(f"[{time.time()-t0:6.1f}s] {l}", end='', flush=True)
