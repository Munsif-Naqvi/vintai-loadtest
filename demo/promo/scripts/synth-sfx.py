"""Synthesised SFX for the v6 cut (Freesound is unreachable from here).
Deterministic: fixed seeds. Writes 48k mono WAVs to public/v6/sfx/."""
import numpy as np, wave, os, sys
SR = 48000
out = sys.argv[1] if len(sys.argv) > 1 else 'public/v6/sfx'
os.makedirs(out, exist_ok=True)
rng = np.random.default_rng(7)
t_ = lambda d: np.arange(int(SR * d)) / SR

def lp(x, fc):  # one-pole low-pass, fc may be an array
    fc = np.broadcast_to(fc, x.shape); a = np.exp(-2 * np.pi * fc / SR); y = np.zeros_like(x); s = 0.0
    for i in range(len(x)): s = (1 - a[i]) * x[i] + a[i] * s; y[i] = s
    return y
def hp(x, fc): return x - lp(x, fc)
def save(name, x, peak=0.8):
    x = x / (np.max(np.abs(x)) + 1e-9) * peak
    fade = min(len(x), int(SR * 0.01)); x[-fade:] *= np.linspace(1, 0, fade)
    with wave.open(f'{out}/{name}.wav', 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((x * 32767).astype(np.int16).tobytes())

# click: crisp mouse/trackpad tick
t = t_(0.06); n = rng.standard_normal(len(t))
save('click', hp(n, 2500) * np.exp(-t / 0.004) + 0.5 * np.sin(2 * np.pi * 1800 * t) * np.exp(-t / 0.008), 0.55)
# whoosh: swelling band of air with a filter sweep
t = t_(0.55); n = rng.standard_normal(len(t)); env = np.sin(np.pi * np.clip(t / 0.55, 0, 1)) ** 2
save('whoosh', hp(lp(n, 400 + 3200 * env), 180) * env, 0.6)
# swish: short paper slide for page swaps / title words
t = t_(0.28); n = rng.standard_normal(len(t)); env = (t / 0.28) ** 0.5 * np.exp(-t / 0.09)
save('swish', hp(lp(n, 5000), 900) * env, 0.45)
# impact: sub thump + body for the crash zoom and outro
t = t_(1.2); n = rng.standard_normal(len(t))
f = 70 * np.exp(-t / 0.25) + 42
body = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.35)
save('impact', body + 0.35 * lp(n, 1200) * np.exp(-t / 0.05), 0.85)
# chime: confirm / grade result, two soft partials
t = t_(1.4)
x = sum(a * np.sin(2 * np.pi * fr * t) * np.exp(-t / d) for fr, a, d in [(1318.5, 1, .5), (1975.5, .5, .35), (2637, .25, .2)])
x2 = np.zeros_like(x); off = int(SR * 0.09); x2[off:] = (sum(a * np.sin(2 * np.pi * fr * t) * np.exp(-t / d) for fr, a, d in [(1760, .8, .6), (2637, .4, .4)]))[:-off]
save('chime', (x + x2) * np.minimum(1, t / 0.004), 0.5)
# scan: thin rising hum for the AI grading sweep
t = t_(2.3); f = 320 + 260 * t / 2.3
x = np.sin(2 * np.pi * np.cumsum(f) / SR) * 0.4 + 0.2 * np.sin(2 * np.pi * np.cumsum(f * 2.01) / SR)
x *= np.minimum(1, t / 0.3) * np.minimum(1, (2.3 - t) / 0.4) * (0.8 + 0.2 * np.sin(2 * np.pi * 6 * t))
save('scan', x + 0.05 * hp(rng.standard_normal(len(t)), 4000), 0.35)
# riser: into the outro
t = t_(1.6); n = rng.standard_normal(len(t)); env = (t / 1.6) ** 2.2
save('riser', hp(lp(n, 300 + 6000 * env), 300) * env, 0.5)
print('ok')
