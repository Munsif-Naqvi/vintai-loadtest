// Small metrics recorder: log-bucketed latency histograms (constant memory
// however long the run), per-window lines every few seconds, and a JSON +
// CSV report at the end.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { RESULTS_DIR } from './env.mjs'

const BUCKET_RATIO = 1.04 // ~2% precision
const LOG_RATIO = Math.log(BUCKET_RATIO)

class Histogram {
  constructor() {
    this.buckets = new Map()
    this.count = 0
    this.max = 0
  }
  add(ms) {
    const v = Math.max(ms, 0.1)
    const b = Math.floor(Math.log(v) / LOG_RATIO)
    this.buckets.set(b, (this.buckets.get(b) || 0) + 1)
    this.count++
    if (v > this.max) this.max = v
  }
  merge(other) {
    for (const [b, n] of other.buckets) this.buckets.set(b, (this.buckets.get(b) || 0) + n)
    this.count += other.count
    this.max = Math.max(this.max, other.max)
  }
  percentile(p) {
    if (!this.count) return null
    const target = Math.ceil((p / 100) * this.count)
    let seen = 0
    for (const b of [...this.buckets.keys()].sort((x, y) => x - y)) {
      seen += this.buckets.get(b)
      if (seen >= target) return Math.min(Math.pow(BUCKET_RATIO, b + 0.5), this.max)
    }
    return this.max
  }
}

class OpStats {
  constructor() {
    this.hist = new Histogram()
    this.ok = 0
    this.errors = 0
    this.errorSamples = new Map()
  }
}

export class Metrics {
  constructor(scenario, { intervalMs = 10_000, thresholds = {} } = {}) {
    this.scenario = scenario
    this.thresholds = thresholds
    this.total = new Map()
    this.window = new Map()
    this.counters = new Map()
    this.gauges = new Map()
    this.timeline = []
    this.startedAt = Date.now()
    this.intervalMs = intervalMs
    this.timer = setInterval(() => this.flushWindow(), intervalMs)
    this.timer.unref()
  }

  // Wraps an async call: records latency, success and error.
  async time(name, fn) {
    const start = performance.now()
    try {
      const result = await fn()
      this.record(name, performance.now() - start, true)
      return result
    } catch (error) {
      this.record(name, performance.now() - start, false, error)
      throw error
    }
  }

  record(name, ms, ok, error) {
    for (const map of [this.total, this.window]) {
      let s = map.get(name)
      if (!s) map.set(name, (s = new OpStats()))
      if (ok) {
        s.ok++
        s.hist.add(ms)
      } else {
        s.errors++
        const msg = String(error?.message || error || 'error').slice(0, 160)
        if (s.errorSamples.size < 5 || s.errorSamples.has(msg)) {
          s.errorSamples.set(msg, (s.errorSamples.get(msg) || 0) + 1)
        }
      }
    }
  }

  // Latency-only sample (e.g. realtime delivery), never an error.
  sample(name, ms) {
    this.record(name, ms, true)
  }

  count(name, n = 1) {
    this.counters.set(name, (this.counters.get(name) || 0) + n)
  }

  gauge(name, fn) {
    this.gauges.set(name, fn)
  }

  flushWindow() {
    const elapsed = Math.round((Date.now() - this.startedAt) / 1000)
    const seconds = this.intervalMs / 1000
    const load = os.loadavg()[0].toFixed(1)
    const mem = Math.round(process.memoryUsage().rss / 1024 / 1024)
    // The machine's load goes into timeline.csv too (machine_load), so a run
    // can be checked afterwards for whether this machine was the limit.
    const gaugeValues = { ...Object.fromEntries([...this.gauges].map(([k, fn]) => [k, fn()])), machine_load: +load, process_mb: mem }
    const gaugeText = Object.entries(gaugeValues).map(([k, v]) => `${k}=${v}`).join('  ')
    console.log(`\n[t+${elapsed}s] ${gaugeText}  (this machine: load ${load}, ${mem} MB)`)
    const rows = []
    for (const [name, s] of [...this.window].sort()) {
      const n = s.ok + s.errors
      const row = {
        t: elapsed,
        op: name,
        rps: +(n / seconds).toFixed(1),
        p50: round(s.hist.percentile(50)),
        p95: round(s.hist.percentile(95)),
        errorPct: n ? +((s.errors / n) * 100).toFixed(2) : 0,
        ...gaugeValues,
      }
      rows.push(row)
      this.timeline.push(row)
      const errText = s.errors ? `  errors ${row.errorPct}%  e.g. ${[...s.errorSamples.keys()][0]}` : ''
      console.log(
        `  ${name.padEnd(34)} ${String(row.rps).padStart(7)}/s  p50 ${fmt(row.p50)}  p95 ${fmt(row.p95)}${errText}`
      )
    }
    if (!rows.length) this.timeline.push({ t: elapsed, op: '(idle)', ...gaugeValues })
    this.window = new Map()
  }

  summary() {
    const ops = {}
    for (const [name, s] of [...this.total].sort()) {
      const n = s.ok + s.errors
      ops[name] = {
        requests: n,
        errors: s.errors,
        errorPct: n ? +((s.errors / n) * 100).toFixed(2) : 0,
        p50: round(s.hist.percentile(50)),
        p95: round(s.hist.percentile(95)),
        p99: round(s.hist.percentile(99)),
        max: round(s.hist.max),
        errorSamples: Object.fromEntries(s.errorSamples),
      }
    }
    return ops
  }

  // Stops the timer, prints the verdict and writes results/<run>/.
  finish(extra = {}) {
    clearInterval(this.timer)
    this.flushWindow()
    const ops = this.summary()
    const verdicts = []
    for (const [name, s] of Object.entries(ops)) {
      const t = this.thresholds[name] || this.thresholds.default
      if (!t) continue
      const problems = []
      if (t.p95 != null && s.p95 != null && s.p95 > t.p95) problems.push(`p95 ${fmt(s.p95)} > ${fmt(t.p95)}`)
      if (t.errorPct != null && s.errorPct > t.errorPct) problems.push(`errors ${s.errorPct}% > ${t.errorPct}%`)
      verdicts.push({ op: name, pass: problems.length === 0, problems })
    }
    for (const check of extra.checks || []) verdicts.push(check)

    console.log('\n================ SUMMARY ================')
    for (const [name, s] of Object.entries(ops)) {
      console.log(
        `${name.padEnd(34)} n=${String(s.requests).padStart(8)}  p50 ${fmt(s.p50)}  p95 ${fmt(s.p95)}  p99 ${fmt(s.p99)}  errors ${s.errorPct}%`
      )
      for (const [msg, n] of Object.entries(s.errorSamples)) console.log(`    ${n}× ${msg}`)
    }
    if (this.counters.size) {
      console.log('\nCounters:')
      for (const [k, v] of this.counters) console.log(`  ${k}: ${v}`)
    }
    console.log('\nVerdict:')
    for (const v of verdicts) console.log(`  ${v.pass ? 'PASS' : 'FAIL'}  ${v.op}${v.problems.length ? '  — ' + v.problems.join('; ') : ''}`)
    const passed = verdicts.every((v) => v.pass)
    console.log(`\nOverall: ${passed ? 'PASS' : 'FAIL'}`)

    const stamp = new Date(this.startedAt).toISOString().replace(/[:.]/g, '-').slice(0, 19)
    const dir = path.join(RESULTS_DIR, `${stamp}-${this.scenario}${extra.label ? '-' + extra.label : ''}`)
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(
      path.join(dir, 'summary.json'),
      JSON.stringify(
        {
          scenario: this.scenario,
          startedAt: new Date(this.startedAt).toISOString(),
          durationSeconds: Math.round((Date.now() - this.startedAt) / 1000),
          options: extra.options,
          host: os.hostname(),
          ops,
          counters: Object.fromEntries(this.counters),
          verdicts,
          passed,
          ...(extra.details ? { details: extra.details } : {}),
        },
        null,
        2
      )
    )
    const keys = [...new Set(this.timeline.flatMap((r) => Object.keys(r)))]
    const csv = [keys.join(','), ...this.timeline.map((r) => keys.map((k) => r[k] ?? '').join(','))].join('\n')
    fs.writeFileSync(path.join(dir, 'timeline.csv'), csv)
    for (const [name, content] of Object.entries(extra.files || {})) fs.writeFileSync(path.join(dir, name), content)
    console.log(`Results written to ${path.relative(process.cwd(), dir)}/`)
    return passed
  }
}

function round(v) {
  return v == null ? null : Math.round(v)
}

function fmt(ms) {
  if (ms == null) return '    -'
  return ms >= 1000 ? `${(ms / 1000).toFixed(2)}s`.padStart(6) : `${Math.round(ms)}ms`.padStart(6)
}
