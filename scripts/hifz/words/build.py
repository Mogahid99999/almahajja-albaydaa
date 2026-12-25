#!/usr/bin/env python3
"""
The recordings of single words, as page packs for our own server.

Runs on the server itself (see README.md): fetches every word's recording from its source,
encodes it smaller, checks each one, and writes a pack per mushaf page with an index.

  python3 build.py <work dir>      # manifest.txt must be in it; every step resumes where it stopped

Needs python3 and ffmpeg/ffprobe on the PATH, nothing else.
"""
import hashlib, json, os, re, struct, subprocess, sys, time, urllib.error, urllib.request
from concurrent.futures import ThreadPoolExecutor

SOURCE = os.environ.get('WORDS_SOURCE', 'https://audio.qurancdn.com/wbw')
API = 'https://api.quran.com/api/v4'
VERSION = '1'
FETCH_AT_ONCE = 6
ENCODE_AT_ONCE = int(os.environ.get('WORDS_ENCODE_AT_ONCE', '2'))
# One voice, alone: one channel at 64 kb/s AAC holds all of it. The source is 192-320 kb/s stereo of the same voice.
ENCODE = ['-vn', '-ac', '1', '-c:a', 'aac', '-b:a', '64k', '-movflags', '+faststart']
# A copy may differ from its source by the encoder's own frame, no more.
DRIFT_S = 0.08

work = sys.argv[1]
src, enc, out = (os.path.join(work, d) for d in ('src', 'enc', os.path.join('out', VERSION)))
for d in (src, enc, out):
    os.makedirs(d, exist_ok=True)

# manifest.txt: a line per ayah — its number in the mushaf (from 0), page, sura, ayah, then a tab and its words as the app has them.
ayat = []
for l in open(os.path.join(work, 'manifest.txt'), encoding='utf-8'):
    if l.strip():
        head, text = l.rstrip('\n').split('\t')
        ayat.append((*map(int, head.split()), text.split(' ')))


def say(*x):
    line = time.strftime('%H:%M:%S ') + ' '.join(map(str, x))
    print(line, flush=True)
    with open(os.path.join(work, 'status.txt'), 'a') as f:
        f.write(line + '\n')


def get(url, to):
    for attempt in range(6):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'curl/8'})
            with urllib.request.urlopen(req, timeout=40) as r:
                data = r.read()
            if len(data) < 500:
                raise IOError('too small')
            with open(to + '.part', 'wb') as f:
                f.write(data)
            os.replace(to + '.part', to)
            return 200
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return 404
            time.sleep(2 + attempt * 3)
        except Exception:
            time.sleep(2 + attempt * 3)
    return 0


def api(url):
    for attempt in range(6):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'curl/8', 'Accept': 'application/json'}), timeout=60) as r:
                return json.load(r)
        except Exception:
            time.sleep(3 + attempt * 4)
    raise IOError(url)


def source_words():
    """The source's own list: for every ayah, its words in order (how it cuts the ayah into words)."""
    path = os.path.join(work, 'source.json')
    if os.path.exists(path):
        return json.load(open(path, encoding='utf-8'))
    out = {}
    for s in range(1, 115):
        page = 1
        while page:
            x = api(f'{API}/verses/by_chapter/{s}?words=true&word_fields=text_uthmani,audio_url&per_page=50&page={page}')
            for v in x['verses']:
                out[v['verse_key']] = [[w['text_uthmani'], (w.get('audio_url') or '').split('/')[-1][:-4]] for w in v['words'] if w['char_type_name'] == 'word']
            page = x['pagination'].get('next_page')
        if s % 10 == 0:
            say('source list: sura', s)
    json.dump(out, open(path, 'w', encoding='utf-8'), ensure_ascii=False)
    return out


FOLD = str.maketrans({'\u0671': '', 'ا': '', 'أ': '', 'إ': '', 'آ': '', 'ء': '', 'ؤ': 'و', 'ئ': 'ي', 'ى': 'ي', 'ة': 'ه'})
bare = lambda t: ''.join(c for c in t.translate(FOLD) if '\u0621' <= c <= '\u064A')


def align(ours, theirs):
    """Where the two texts cut their words differently («بعد ما» as one word, «لوما» as two): each of our
    words gets the source words that share its letters, by where the letters fall in the ayah."""
    def spans(L):
        at, out = 0, []
        for t in L:
            n = max(1, len(bare(t)))
            out.append((at, at + n))
            at += n
        return out, at
    A, na = spans(ours)
    B, nb = spans([t for t, _ in theirs])
    got = []
    for a0, a1 in A:
        x0, x1 = a0 * nb / na, a1 * nb / na
        L = [j for j, (b0, b1) in enumerate(B) if min(x1, b1) - max(x0, b0) > 0.5 * min(x1 - x0, b1 - b0)]
        got.append(L or [min(range(len(B)), key=lambda j: abs((B[j][0] + B[j][1]) / 2 - (x0 + x1) / 2))])
    return got


def plan():
    """For each of our words: the recordings that say it (one; two where the source cuts our word in two)."""
    src_words = source_words()
    words, odd, none = [], [], []
    for g, p, s, a, ours in ayat:
        # The source's files are numbered by the word's place in the ayah, from 1. Its list names other numbers
        # (they skip at some pause marks) that its files do not follow — checked on 2026-12-24: every ayah has
        # exactly as many files as words, and none at the list's higher numbers. So only the list's words are used.
        theirs = [[t, f'{s:03d}_{a:03d}_{j + 1:03d}'] for j, (t, _) in enumerate(src_words.get(f'{s}:{a}') or [])]
        if any(not f for _, f in theirs) or not theirs:
            none.append(f'{s}:{a}')
            continue
        if len(theirs) == len(ours):
            m = [[j] for j in range(len(ours))]
        else:
            m = align(ours, theirs)
            odd.append({'ayah': f'{s}:{a}', 'ours': ours, 'theirs': [t for t, _ in theirs], 'map': m})
        for i, L in enumerate(m):
            words.append((g, p, i + 1, [theirs[j][1] for j in L]))
    json.dump(odd, open(os.path.join(work, 'odd.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    say('plan:', len(words), 'words;', len(odd), 'ayat cut differently (odd.json);', len(none), 'ayat with no recordings', none[:10])
    return words


def fetch(files):
    todo = [f for f in files if not os.path.exists(os.path.join(src, f + '.mp3'))]
    say('fetch: to do', len(todo), 'of', len(files))
    bad = []
    done = [0]

    def one(f):
        to = os.path.join(src, f + '.mp3')
        code = get(f'{SOURCE}/{f}.mp3', to)
        # The source's edge keeps an old «not found» for a few words that are there.
        if code == 404:
            code = get(f'{SOURCE}/{f}.mp3?v={int(time.time())}', to)
        if code != 200:
            bad.append((f, code))
        done[0] += 1
        if done[0] % 2000 == 0:
            say('fetch:', done[0], '/', len(todo), 'bad', len(bad))

    with ThreadPoolExecutor(FETCH_AT_ONCE) as ex:
        list(ex.map(one, todo))
    json.dump(sorted(bad), open(os.path.join(work, 'missing.json'), 'w'))
    say('fetch: done. missing', len(bad), bad[:10])
    return not bad


def seconds(path):
    r = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path], capture_output=True, text=True)
    try:
        return float(r.stdout.strip())
    except ValueError:
        return -1.0


DURATION = re.compile(r'Duration: (\d+:\d+:\d+\.\d+)')
TIME = re.compile(r'time=(\d+:\d+:\d+\.\d+)')
clock = lambda t: sum(float(x) * k for x, k in zip(t.split(':'), (3600, 60, 1)))


def encode(words):
    out_of = lambda g, i: os.path.join(enc, f'{g}_{i}.m4a')
    todo = [x for x in words if not os.path.exists(out_of(x[0], x[2]))]
    say('encode: to do', len(todo))
    bad = []
    done = [0]

    def one(x):
        g, p, i, files = x
        ins = [os.path.join(src, f + '.mp3') for f in files]
        b = out_of(g, i)
        tmp = b + '.part.m4a'
        # Two runs a word, not four: the first tells how long each source is, the second decodes the copy whole.
        args = ['ffmpeg', '-hide_banner', '-nostats', '-y']
        for a in ins:
            args += ['-i', a]
        # Our word is two of the source's: its two recordings, one after the other.
        if len(ins) > 1:
            args += ['-filter_complex', ''.join(f'[{k}:a]' for k in range(len(ins))) + f'concat=n={len(ins)}:v=0:a=1[o]', '-map', '[o]']
        r = subprocess.run([*args, *ENCODE, tmp], capture_output=True, text=True)
        told = [clock(m) for m in DURATION.findall(r.stderr)]
        da = sum(told) if len(told) == len(ins) else -1.0
        db, clean = -1.0, False
        if r.returncode == 0:
            v = subprocess.run(['ffmpeg', '-hide_banner', '-v', 'error', '-stats', '-i', tmp, '-f', 'null', '-'], capture_output=True, text=True)
            at = TIME.findall(v.stderr)
            db = clock(at[-1]) if at else -1.0
            # Nothing but the progress line: no error in the decoding.
            clean = v.returncode == 0 and not [l for l in v.stderr.replace('\r', '\n').split('\n') if l.strip() and 'time=' not in l]
        # Decoded whole, with no error, and as long as its source.
        ok = clean and da > 0 and abs(da - db) <= DRIFT_S * len(ins)
        if clean and not ok and len(ins) == 1:
            # Some sources say in their header more than they hold: the copy is then measured against the source decoded.
            v = subprocess.run(['ffmpeg', '-hide_banner', '-v', 'error', '-stats', '-i', ins[0], '-f', 'null', '-'], capture_output=True, text=True)
            at = TIME.findall(v.stderr)
            ok = bool(at) and v.returncode == 0 and abs(clock(at[-1]) - db) <= DRIFT_S / 2 and da - db <= 0.25
        if ok:
            os.replace(tmp, b)
        else:
            bad.append((f'{g}_{i}', round(da, 3), round(db, 3), r.stderr.strip()[:120]))
            if os.path.exists(tmp):
                os.remove(tmp)
        done[0] += 1
        if done[0] % 2000 == 0:
            say('encode:', done[0], '/', len(todo), 'bad', len(bad))

    with ThreadPoolExecutor(ENCODE_AT_ONCE) as ex:
        list(ex.map(one, todo))
    json.dump(sorted(bad), open(os.path.join(work, 'unencoded.json'), 'w'))
    say('encode: done. bad', len(bad), bad[:5])
    return not bad


def pack(words):
    pages = []
    total = 0
    for p in range(1, 605):
        head, body, at = {}, [], 0
        for g, pg, i, files in words:
            if pg != p:
                continue
            data = open(os.path.join(enc, f'{g}_{i}.m4a'), 'rb').read()
            head[f'{g}:{i}'] = [at, len(data)]
            body.append(data)
            at += len(data)
        h = json.dumps({'v': 1, 'p': p, 'w': head}, separators=(',', ':')).encode()
        blob = b'MWP1' + struct.pack('<I', len(h)) + h + b''.join(body)
        with open(os.path.join(out, f'p{p:03d}.pack'), 'wb') as f:
            f.write(blob)
        pages.append([len(blob), hashlib.md5(blob).hexdigest()])
        total += len(blob)
    index = {'v': 1, 'version': VERSION, 'words': len(words), 'bytes': total, 'pages': pages}
    json.dump(index, open(os.path.join(out, 'index.json'), 'w'), separators=(',', ':'))
    used = {f for w in words for f in w[3]}
    say('pack: done.', len(pages), 'pages,', total, 'bytes; source bytes', sum(os.path.getsize(os.path.join(src, f + '.mp3')) for f in used))


words = plan()
if '--plan' in sys.argv:
    sys.exit(0)
if fetch(sorted({f for w in words for f in w[3]})) and encode(words):
    pack(words)
    say('ALL-DONE')
else:
    say('STOPPED: see missing.json / unencoded.json')
