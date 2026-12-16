/**
 * Numbers the Hifz engine needs, derived from the approved text — never the text
 * itself. Writes src/hifz/data/engine.json and prints the SQL rows for the
 * server's quran_ayah_weight when asked:
 *
 *   node scripts/hifz/build-engine-data.mjs [--sql]
 *
 * weight: an ayah's share of its page by letters, in millionths; every page sums
 *         to exactly 1 000 000, the mushaf to 604 000 000.
 * rub:    first ayah of each of the 240 quarters. 199 carry the «۞» mark in the
 *         text; the other 41 start a sura. Each fourth one is a hizb start
 *         (Tanzil). The quarter in al-Hijr starts at ayah 49 until the sheikh
 *         decides otherwise: that is data, change it here.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const TEXT_SHA = '9632438840745afe2309390bdb25da73a7a2d0ca5d3427f2ba8641acf06c7f31';
const RUB = [0,32,50,66,81,98,112,130,148,164,183,195,209,225,239,249,259,269,278,289,307,325,344,367,385,405,425,445,463,478,493,504,516,528,550,566,580,592,606,627,640,655,669,680,695,709,719,735,750,765,777,801,824,847,862,883,899,915,929,939,954,984,1000,1018,1041,1070,1095,1109,1124,1142,1160,1181,1200,1220,1235,1253,1268,1280,1294,1309,1327,1345,1356,1374,1389,1416,1434,1453,1478,1496,1513,1533,1556,1580,1602,1625,1648,1672,1696,1711,1725,1741,1759,1777,1802,1850,1901,1930,1951,1975,1990,2011,2029,2051,2078,2098,2127,2156,2171,2190,2214,2238,2271,2308,2348,2402,2430,2458,2483,2511,2533,2565,2595,2613,2632,2654,2673,2708,2747,2791,2811,2825,2843,2855,2875,2907,2932,2983,3042,3112,3159,3185,3214,3240,3263,3280,3302,3327,3340,3365,3385,3409,3439,3462,3490,3513,3533,3550,3563,3583,3592,3615,3629,3651,3674,3700,3732,3764,3809,3870,3932,3990,4021,4065,4089,4110,4133,4153,4173,4198,4226,4242,4264,4284,4298,4322,4348,4381,4430,4484,4510,4530,4554,4577,4600,4612,4625,4656,4705,4758,4809,4854,4901,4979,5053,5090,5104,5117,5136,5156,5177,5191,5217,5229,5241,5271,5323,5393,5447,5494,5551,5609,5672,5758,5829,5884,5948,6023,6090,6154];

const must = (ok, what) => {
  if (!ok) {
    console.error('FAIL:', what);
    process.exit(1);
  }
};
const raw = fs.readFileSync(path.join(root, 'assets/mushaf/hafs-v22.txt'));
must(crypto.createHash('sha256').update(raw).digest('hex') === TEXT_SHA, 'the approved text changed');
const text = raw.toString('utf8').trimEnd().split('\n');
must(text.length === 6236, '6236 ayat');
const { S, P, J } = JSON.parse(fs.readFileSync(path.join(root, 'src/mushaf/data/layout.json'), 'utf8'));

const marked = text.flatMap((t, g) => (t.includes('۞') ? [g] : []));
const suraStarts = new Set(S.map((s) => s[0]));
must(RUB.length === 240 && RUB.every((g, i) => !i || g > RUB[i - 1]), '240 quarters in order');
must(marked.length === 199 && marked.every((g) => RUB.includes(g)), 'every «۞» starts a quarter');
must(RUB.every((g) => marked.includes(g) || suraStarts.has(g)), 'an unmarked quarter starts a sura');
must(J.every((g, i) => RUB[i * 8] === g), 'every juz starts a quarter');

const MICRO = 1_000_000;
const weight = [];
for (let p = 0; p < 604; p++) {
  const end = p < 603 ? P[p + 1] : text.length;
  const letters = text.slice(P[p], end).map((t) => t.replace(/[^ء-يٱ]/g, '').length);
  const total = letters.reduce((a, b) => a + b, 0);
  const exact = letters.map((n) => (n / total) * MICRO);
  const w = exact.map(Math.floor);
  // Largest remainders take what flooring left, so the page is exactly one.
  const left = MICRO - w.reduce((a, b) => a + b, 0);
  exact.map((v, i) => [v - w[i], i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).slice(0, left).forEach(([, i]) => w[i]++);
  must(w.every((v) => v > 0) && w.reduce((a, b) => a + b, 0) === MICRO, `page ${p + 1} weighs 1`);
  weight.push(...w);
}

if (process.argv.includes('--sql')) {
  // Cumulative, so a range costs one subtraction: up_to(g) = weight of 0..g.
  let t = 0;
  const rows = weight.map((w, g) => `(${g},${(t += w)})`);
  for (let i = 0; i < rows.length; i += 12) console.log(rows.slice(i, i + 12).join(',') + (i + 12 < rows.length ? ',' : ''));
} else {
  fs.writeFileSync(path.join(root, 'src/hifz/data/engine.json'), JSON.stringify({ v: 1, textSha: TEXT_SHA, rub: RUB, weight }) + '\n');
  console.log('engine.json: 240 quarters,', weight.length, 'weights');
}
