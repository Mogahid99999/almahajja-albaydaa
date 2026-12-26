"""What the testers' phones reported (staging only). Run from the repository root:

    python scripts/tasmee/test-reports/read.py            # a line per report, newest first
    python scripts/tasmee/test-reports/read.py 42         # the whole of report 42, as JSON

Reads SUPABASE_PROJECT_ID and SUPABASE_ACCESS_TOKEN from .env.staging.local.
"""
import json, re, sys, urllib.request

PRODUCTION = 'prpyxnxgkpspjoxvcaro'
env = dict(m.groups() for m in (re.match(r'([A-Z_]+)=(.*)', l.strip()) for l in open('.env.staging.local', encoding='utf-8')) if m)
ref = env['SUPABASE_PROJECT_ID'].strip('"')
assert ref != PRODUCTION, 'this table lives on staging only'


def q(sql):
    r = urllib.request.Request(
        f'https://api.supabase.com/v1/projects/{ref}/database/query', data=json.dumps({'query': sql}).encode(),
        headers={'Authorization': 'Bearer ' + env['SUPABASE_ACCESS_TOKEN'].strip('"'), 'Content-Type': 'application/json',
                 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126 Safari/537.36'})
    return json.load(urllib.request.urlopen(r, timeout=60))


KIND = {1: 'take', 2: 'refused', 3: 'error', 4: 'ended'}
if len(sys.argv) > 1:
    print(json.dumps(q(f'select * from public.tasmee_test_reports where id = {int(sys.argv[1])}'), ensure_ascii=False, indent=1))
else:
    rows = q("""select id, happened, kind, left(user_id::text, 6) who,
        device->>'brand' brand, device->>'model' model, device->>'android' android, device->>'ramMb' ram, device->>'build' build,
        body->>'a' a, body->>'b' b, body->>'seconds' seconds, body->>'readyMs' ready, body->>'judgeMs' judge,
        body->'late'->>'mid' late_mid, body->'late'->>'most' late_most, body->>'why' why, body->>'reason' reason,
        left(coalesce(body->>'error', body->>'message', body->>'text', body->>'readout', ''), 90) said,
        (select count(*) from jsonb_array_elements_text(body->'marks') m where m in ('wrong', 'missed')) red
      from public.tasmee_test_reports order by happened desc limit 300""")
    for r in rows:
        head = f"{r['id']:>5} {r['happened'][:16]} {KIND[r['kind']]:<8} {r['who']} {r['brand']} {r['model']} · A{r['android']} · {r['ram']}MB · {r['build']}"
        if r['kind'] == 1:
            print(f"{head} | {r['a']}–{r['b']} {float(r['seconds'] or 0):.0f}s ready {r['ready']}ms judge {r['judge']}ms late {r['late_mid']}/{r['late_most']}ms red {r['red']} {r['said']}")
        else:
            print(f"{head} | {r['why'] or r['reason'] or ''} {r['said']}")
    print(len(rows), 'reports')
