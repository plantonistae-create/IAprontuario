"""Agrupa trechos por voz, só com numpy, no próprio computador. Não identifica pessoas nem guarda voz.
Uso: vozes.py consulta.wav whisper.json saida.json"""
import json, sys, wave
import numpy as np

SR, N, HOP = 16000, 400, 160

def filtros(n=26):
    mel = lambda f: 2595 * np.log10(1 + f / 700)
    inv = lambda m: 700 * (10 ** (m / 2595) - 1)
    p = np.floor((513) * inv(np.linspace(mel(80), mel(7600), n + 2)) / SR).astype(int)
    b = np.zeros((n, 257))
    for i in range(n):
        a, c, d = p[i:i + 3]
        for k in range(a, c): b[i, k] = (k - a) / max(1, c - a)
        for k in range(c, d): b[i, k] = (d - k) / max(1, d - c)
    return b

BANCO = filtros()
DCT = np.cos(np.pi * np.arange(1, 20)[:, None] * (np.arange(26) + .5) / 26)

def medir(x):
    """Timbre médio e altura da voz de um trecho. None quando há pouca fala."""
    if len(x) < N * 4: return None
    q = np.lib.stride_tricks.sliding_window_view(x, N)[::HOP]
    e = np.sqrt((q ** 2).mean(1))
    q = q[e > max(.004, .25 * np.percentile(e, 95))]
    if len(q) < 25: return None                                   # menos de 1/4 s de fala
    s = np.abs(np.fft.rfft(q * np.hamming(N), 512)) ** 2
    c = np.log(s @ BANCO.T + 1e-9) @ DCT.T
    # Altura: autocorrelação entre 70 e 350 Hz, só em quadros com voz clara.
    z = q - q.mean(1, keepdims=True)
    a = np.fft.irfft(np.abs(np.fft.rfft(z, 1024)) ** 2)[:, :N]
    faixa = a[:, SR // 350:SR // 70] / (a[:, :1] + 1e-9)
    ok = faixa.max(1) > .4
    f0 = np.median(SR / (faixa[ok].argmax(1) + SR // 350)) if ok.sum() > 8 else np.nan
    return np.concatenate([c.mean(0), c.std(0) * .5]), f0, len(q)

def agrupar(m, peso, k=2):
    """k-médias ponderado, com várias partidas fixas; devolve grupo e folga de cada trecho (0 a 1)."""
    melhor = None
    for semente in range(20):
        r = np.random.default_rng(semente)
        c = m[r.choice(len(m), k, replace=False, p=peso / peso.sum())]
        for _ in range(50):
            d = ((m[:, None] - c[None]) ** 2).sum(2); g = d.argmin(1)
            if len(set(g)) < k: break
            n = np.stack([np.average(m[g == i], axis=0, weights=peso[g == i]) for i in range(k)])
            if np.allclose(n, c): break
            c = n
        custo = (d.min(1) * peso).sum()
        if len(set(g)) == k and (melhor is None or custo < melhor[0]): melhor = (custo, g, np.sort(d, 1))
    if melhor is None: return None
    d = np.sqrt(melhor[2])
    return melhor[1], (d[:, 1] - d[:, 0]) / (d[:, 1] + d[:, 0] + 1e-9)

def main(wav, trans, saida):
    with wave.open(wav, 'rb') as w:
        assert (w.getnchannels(), w.getsampwidth(), w.getframerate()) == (1, 2, SR), 'Use WAV mono PCM de 16 kHz.'
        x = np.frombuffer(w.readframes(w.getnframes()), '<i2').astype(np.float32) / 32768
    linhas = [t for t in json.load(open(trans, encoding='utf-8'))['transcription'] if t['text'].strip()]
    med = [medir(x[t['offsets']['from'] * 16:t['offsets']['to'] * 16]) for t in linhas]
    uteis = [i for i, m in enumerate(med) if m]
    out = [{'texto': t['text'].strip(), 'voz': None, 'folga': 0} for t in linhas]
    if len(uteis) >= 4:
        m = np.stack([med[i][0] for i in uteis]); f = np.array([med[i][1] for i in uteis])
        f = np.where(np.isnan(f), np.nanmedian(f) if (~np.isnan(f)).any() else 150, f)
        m = (m - m.mean(0)) / (m.std(0) + 1e-6)
        h = np.log2(f); h = (h - h.mean()) / (h.std() + 1e-6)
        m = np.column_stack([m, h * 4])                              # a altura vale por várias medidas de timbre
        r = agrupar(m, np.array([med[i][2] for i in uteis], float))
        if r:
            for i, g, folga in zip(uteis, *r): out[i].update(voz=int(g), folga=round(float(folga), 3))
    json.dump(out, open(saida, 'w', encoding='utf-8'), ensure_ascii=False)

if __name__ == '__main__': main(*sys.argv[1:4])
