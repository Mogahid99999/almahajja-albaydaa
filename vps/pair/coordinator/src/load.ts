// The load of the whole server, read from /proc every five seconds (it is not
// namespaced: a container sees the host's). Decides three things: stop, go
// slowly, or go; and why. The sound itself is told by the phones.

import { readFile } from 'node:fs/promises';
import type { Numbers } from './settings.js';

export interface Sample {
  cpu: number; // 0–1 of all the cores
  core: number; // the busiest core
  steal: number;
  memMb: number; // available
  drops: number; // packets the voice server dropped since the last sample
}

/** What a phone says of its own sound. */
export interface Quality {
  loss: number;
  rtt: number;
  at: number;
}

type Cpu = { all: number; idle: number; steal: number };

/** Reads /proc by differences: the first call answers null. */
export function procReader(drops: () => Promise<number>, proc = '/proc'): () => Promise<Sample | null> {
  let last: { cpus: Cpu[]; drops: number } | null = null;
  return async () => {
    const [stat, mem, d] = await Promise.all([readFile(`${proc}/stat`, 'utf8'), readFile(`${proc}/meminfo`, 'utf8'), drops()]);
    const cpus = stat
      .split('\n')
      .filter((l) => l.startsWith('cpu'))
      .map((l) => {
        const n = l.trim().split(/\s+/).slice(1, 9).map(Number);
        return { all: n.reduce((a, b) => a + b, 0), idle: (n[3] ?? 0) + (n[4] ?? 0), steal: n[7] ?? 0 };
      });
    const memMb = Number(/MemAvailable:\s+(\d+)/.exec(mem)?.[1] ?? NaN) / 1024;
    const was = last;
    last = { cpus, drops: d };
    if (!was || was.cpus.length !== cpus.length || !cpus[0] || Number.isNaN(memMb)) return null;
    const busy = cpus.map((c, i) => {
      const w = was.cpus[i]!, t = c.all - w.all;
      return t > 0 ? 1 - (c.idle - w.idle) / t : 0;
    });
    const t = cpus[0].all - was.cpus[0]!.all;
    return { cpu: busy[0]!, core: Math.max(...busy.slice(1)), steal: t > 0 ? (cpus[0].steal - was.cpus[0]!.steal) / t : 0, memMb, drops: Math.max(0, d - was.drops) };
  };
}

export class Load {
  private s: (Sample & { at: number })[] = [];
  private stopped = false;
  private calmFrom = 0;
  private slowUntil = 0;
  private rtt0 = 0; // the usual round trip, learnt slowly
  private rttBad = 0;
  soundBad = false;

  constructor(private k: () => Numbers, private born: number) {}

  push(x: Sample | null, now: number): void {
    if (x) this.s.push({ ...x, at: now });
    this.s = this.s.filter((y) => y.at > now - 60_000);
    const k = this.k(), m = this.mean();
    if (!this.stopped) return;
    if (m >= k.caution || this.reason(now)) this.calmFrom = 0;
    else if (!this.calmFrom) this.calmFrom = now;
    else if (now - this.calmFrom >= k.calm) {
      this.stopped = false;
      this.slowUntil = now + k.recover;
    }
  }

  mean(): number {
    return this.s.length ? this.s.reduce((a, x) => a + x.cpu, 0) / this.s.length : 0;
  }

  private every(now: number, ms: number, f: (x: Sample) => boolean): boolean {
    const L = this.s.filter((x) => x.at > now - ms);
    return L.length >= Math.floor(ms / 5000) && L.every(f);
  }

  /** Other than the expected load: the first that stops, or ''. */
  reason(now: number): string {
    const k = this.k(), l = this.s[this.s.length - 1];
    if ((l?.at ?? this.born) < now - k.blind) return 'blind';
    if (!l) return 'blind'; // just started: nothing is known yet
    if (this.every(now, 10_000, (x) => x.cpu > k.peak)) return 'peak';
    if (this.every(now, 30_000, (x) => x.core > k.peak)) return 'core';
    if (this.every(now, 60_000, (x) => x.steal > k.steal)) return 'steal';
    if (l.memMb < k.memMb) return 'mem';
    if (this.s.filter((x) => x.at > now - 10_000).reduce((a, x) => a + x.drops, 0) > k.drops) return 'drops';
    if (this.soundBad) return 'sound';
    return '';
  }

  /** May one more begin? `recent`: how many began within the last minute. 0 = no, else the least time between two. */
  pace(now: number, recent: number): number {
    const k = this.k(), x = this.mean() + (k.perSession * (recent + 1)) / k.cores, why = this.reason(now);
    if (why === 'blind') return 0;
    if (x >= k.stop || why) {
      this.stopped = true;
      this.calmFrom = 0;
    }
    if (this.stopped) return 0;
    return x >= k.caution || now < this.slowUntil ? k.slow : k.pace;
  }

  /** The sound of every session: the worse of its two phones. Only many bad at once is ours; one is its own network. */
  sound(q: Quality[][], now: number): void {
    const k = this.k(), live = q.map((p) => p.filter((x) => x.at > now - 60_000)).filter((p) => p.length);
    const bad = live.filter((p) => p.some((x) => x.loss > k.loss)).length;
    const r = live.map((p) => Math.max(...p.map((x) => x.rtt))).sort((a, b) => a - b)[Math.floor(live.length / 2)] ?? 0;
    if (live.length >= 2 && this.rtt0 && r > 2 * this.rtt0 && r > 80) this.rttBad ||= now;
    else {
      this.rttBad = 0;
      if (r) this.rtt0 = this.rtt0 ? this.rtt0 * 0.98 + r * 0.02 : r;
    }
    this.soundBad = (bad >= 2 && bad / live.length >= 0.25) || (!!this.rttBad && now - this.rttBad >= 60_000);
  }
}
