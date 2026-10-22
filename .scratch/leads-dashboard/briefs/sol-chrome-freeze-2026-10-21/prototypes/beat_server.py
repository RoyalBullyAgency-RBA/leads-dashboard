# Harmless test page for the Sol/Chrome freeze repro. Serves one page on 127.0.0.1 that reports a
# heartbeat every 2 s plus visibility and Page Lifecycle events; every report is logged with the
# server's receive time. Gaps in the log mean the page's main thread stopped (frozen/throttled).
import http.server, time, sys, urllib.parse, json
LOG = sys.argv[1]
PAGE = b"""<!doctype html><meta charset=utf-8><title>Sol freeze probe</title>
<h1>Sol freeze probe</h1><p>Harmless test page. Heartbeat: <b id=n>0</b></p>
<textarea id=t rows=4 cols=60 placeholder="type here"></textarea>
<script>
let n=0; const id=Math.random().toString(36).slice(2,8);
function send(ev){ fetch('/beat?'+new URLSearchParams({id,ev,n,vis:document.visibilityState,focus:document.hasFocus(),pt:Math.round(performance.now())}),{keepalive:true}).catch(()=>{}); }
setInterval(()=>{ n++; document.getElementById('n').textContent=n; send('beat'); },2000);
for (const e of ['visibilitychange','freeze','resume','pagehide','pageshow','focus','blur']) (e==='freeze'||e==='resume'?document:window).addEventListener(e,()=>send(e),{capture:true});
document.addEventListener('visibilitychange',()=>send('vis'));
send('load');
</script>"""
class H(http.server.BaseHTTPRequestHandler):
    def log_message(self,*a): pass
    def do_GET(self):
        u = urllib.parse.urlparse(self.path)
        if u.path == '/beat':
            q = dict(urllib.parse.parse_qsl(u.query)); q['rx'] = time.strftime('%H:%M:%S', time.gmtime()) + f'.{int(time.time()*1000)%1000:03d}Z'
            with open(LOG,'a') as f: f.write(json.dumps(q)+'\n')
            self.send_response(204); self.end_headers(); return
        self.send_response(200); self.send_header('Content-Type','text/html'); self.end_headers(); self.wfile.write(PAGE)
http.server.ThreadingHTTPServer(('127.0.0.1', 8765), H).serve_forever()
