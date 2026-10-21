import json, os, re, time, hashlib, collections, urllib.request, urllib.error
# Retry the recordings recordings.py missed (#65). Its regex took the first <source>, which on
# every page sits inside an HTML comment and points at '<address>.wav'; the live player uses the
# same address without '.wav'. This reads each saved page, takes the first <source>/<audio> outside
# comments, and fetches that. Writes only new files in recordings/ plus its own manifest.
OUT = '/root/callsling-history-2026-10-21'
R = os.path.join(OUT, 'recordings')
saved = set()
for line in open(os.path.join(OUT, 'recordings-manifest.jsonl')):
    r = json.loads(line)
    if r.get('result') == 'saved':
        saved.add(str(r['call_id']))
todo = [str(c) for c, _ in json.load(open(os.path.join(OUT, 'recordings-todo.json'))) if str(c) not in saved]
LOG = open(os.path.join(OUT, 'recordings-retry1-manifest.jsonl'), 'a')
def utc():
    return time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())
def get(url):
    req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            return r.status, r.headers.get('content-type', ''), r.read()
    except urllib.error.HTTPError as e:
        return e.code, e.headers.get('content-type', ''), e.read()
    except Exception as e:
        return 0, type(e).__name__, b''
print('== retry', len(todo), 'not yet saved', utc(), flush=True)
results = collections.Counter()
for i, call_id in enumerate(todo, 1):
    time.sleep(1)
    rec = {'call_id': call_id, 'at': utc()}
    page = open(os.path.join(R, call_id + '.page.html'), 'rb').read().decode('utf-8', 'replace')
    live = re.findall(r'<(?:source|audio)[^>]*\ssrc=["\']([^"\']+)', re.sub(r'<!--.*?-->', '', page, flags=re.S))
    if not live:
        rec['result'] = 'no live audio source in page'
    else:
        src = live[0].replace('&amp;', '&')
        code, ct, audio = get(src)
        rec.update(audio_url=src, audio_http=code, audio_type=ct, audio_bytes=len(audio))
        if code == 200 and audio and not ct.startswith(('text/', 'application/xml')):
            name = '%s.%s' % (call_id, 'wav' if audio[:4] == b'RIFF' else 'bin')
            path = os.path.join(R, name)
            if os.path.exists(path):
                rec['result'] = 'file already there; not overwritten'
            else:
                with open(path, 'wb') as f:
                    f.write(audio)
                rec.update(result='saved', file='recordings/' + name, sha256=hashlib.sha256(audio).hexdigest())
        else:
            rec['result'] = 'audio not downloaded'
    results[(rec['result'], rec.get('audio_http'))] += 1
    LOG.write(json.dumps(rec) + '\n')
    LOG.flush()
    if i % 100 == 0:
        print('  ', i, 'of', len(todo), dict((str(k), v) for k, v in results.items()), utc(), flush=True)
print('by (result, audio http):', dict((str(k), v) for k, v in results.items()))
print('== done', utc(), flush=True)
