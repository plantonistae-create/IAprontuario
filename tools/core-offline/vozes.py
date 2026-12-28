"""Agrupa trechos por voz, só com numpy, no próprio computador.
Uso: vozes.py consulta.wav whisper.json saida.json ou vozes.py --stdin.
As medidas acústicas ficam na memória e nunca entram no JSON."""
import base64, io, json, sys, wave
import numpy as np

SR, N, HOP = 16000, 400, 160


def filtros(n=26):
    mel = lambda f: 2595 * np.log10(1 + f / 700)
    inv = lambda m: 700 * (10 ** (m / 2595) - 1)
    p = np.floor(513 * inv(np.linspace(mel(80), mel(7600), n + 2)) / SR).astype(int)
    b = np.zeros((n, 257))
    for i in range(n):
        a, c, d = p[i:i + 3]
        for k in range(a, c): b[i, k] = (k - a) / max(1, c - a)
        for k in range(c, d): b[i, k] = (d - k) / max(1, d - c)
    return b

BANCO = filtros()
DCT = np.cos(np.pi * np.arange(1, 20)[:, None] * (np.arange(26) + .5) / 26)


def medir(x):
    """Timbre e altura. Descarta pouca fala, ruído e indícios de vozes misturadas."""
    if len(x) < SR * .35: return None
    q = np.lib.stride_tricks.sliding_window_view(x, N)[::HOP]
    e = np.sqrt((q ** 2).mean(1))
    q = q[e > max(.004, .25 * np.percentile(e, 95))]
    if len(q) < 25: return None
    s = np.abs(np.fft.rfft(q * np.hamming(N), 512)) ** 2
    c = np.log(s @ BANCO.T + 1e-9) @ DCT.T
    z = q - q.mean(1, keepdims=True)
    a = np.fft.irfft(np.abs(np.fft.rfft(z, 1024)) ** 2)[:, :N]
    faixa = a[:, SR // 500:SR // 70] / (a[:, :1] + 1e-9)
    ok = faixa.max(1) > .4
    if ok.sum() < max(25, .25 * len(q)): return None
    alturas = SR / (faixa[ok].argmax(1) + SR // 500)
    f0 = np.median(alturas)
    # Mudança grande dentro da linha pode indicar troca de falante.
    if np.percentile(alturas, 90) / np.percentile(alturas, 10) > 1.45: return None
    # Picos fortes fora dos harmônicos da altura estimada são indício de fala
    # simultânea. É uma trava conservadora, não um detector universal.
    espectro = np.abs(np.fft.rfft(q[ok] * np.hamming(N), 2048)) ** 2
    freq = np.fft.rfftfreq(2048, 1 / SR)
    picos = (espectro[:, 1:-1] > espectro[:, :-2]) & (espectro[:, 1:-1] > espectro[:, 2:])
    fortes = espectro[:, 1:-1] > .18 * espectro.max(1, keepdims=True)
    razao = freq[1:-1] / alturas[:, None]
    fora = np.abs(razao - np.round(razao)) * alturas[:, None] > np.maximum(10, .03 * freq[1:-1])
    if np.mean((picos & fortes & fora & (freq[1:-1] > 70)).any(1)) > .20: return None
    # Duas alturas graves e fortes sustentadas também são ambíguas quando
    # coincidem com harmônicos (por exemplo, tons de 130 e 260 Hz).
    graves = (freq[1:-1] >= 70) & (freq[1:-1] <= 500)
    comparaveis = espectro[:, 1:-1] > .55 * espectro.max(1, keepdims=True)
    if np.mean((picos & graves & comparaveis).sum(1) >= 2) > .65: return None
    return np.concatenate([c.mean(0), c.std(0) * .5]), f0, len(q)


def agrupar(m, peso, k=2):
    """k-médias ponderado, com várias partidas fixas."""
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
        if len(set(g)) == k and (melhor is None or custo < melhor[0]):
            ds = np.sqrt(np.sort(d, 1))
            folga = (ds[:, 1] - ds[:, 0]) / (ds[:, 1] + ds[:, 0] + 1e-9)
            melhor = custo, g, folga, c
    return melhor


def separados(m, peso, resultado):
    _, g, _, c = resultado
    # Distância entre centros / (soma dos raios RMS + piso de 1 unidade).
    # Exigimos distância absoluta >= 3 e razão >= 1,2 para cada par.
    # Medido em voz de computador: uma pessoa só fica até 0,83; duas, de 0,91
    # a 2,75. Entre 0,83 e 1,2 fica INCERTO. Recalibrar com voz humana.
    raios = [np.sqrt(np.average(((m[g == i] - v) ** 2).sum(1), weights=peso[g == i]))
             for i, v in enumerate(c)]
    return all(np.linalg.norm(c[i] - c[j]) >= max(3, 1.2 * (raios[i] + raios[j] + 1))
               for i in range(len(c)) for j in range(i))


def analisar(wav, linhas):
    with wave.open(wav, 'rb') as w:
        assert (w.getnchannels(), w.getsampwidth(), w.getframerate()) == (1, 2, SR), 'Use WAV mono PCM de 16 kHz.'
        x = np.frombuffer(w.readframes(w.getnframes()), '<i2').astype(np.float32) / 32768
    linhas = [t for t in linhas if t['text'].strip()]
    out = [{'texto': t['text'].strip(), 'grupo': None, 'folga': 0} for t in linhas]
    intervalos = []
    for t in linhas:
        tempos = t.get('offsets') or {}
        de, ate = tempos.get('from'), tempos.get('to')
        intervalos.append((de, ate) if isinstance(de, int) and isinstance(ate, int) and 0 <= de < ate <= len(x) / 16 else None)
    med = []
    for i, intervalo in enumerate(intervalos):
        if intervalo is None:
            med.append(None)
            continue
        de, ate = intervalo
        sobreposto = any(j != i and v and de < v[1] and v[0] < ate for j, v in enumerate(intervalos))
        med.append(None if sobreposto else medir(x[de * 16:ate * 16]))
    uteis = [i for i, v in enumerate(med) if v is not None]
    if len(uteis) < 4: return out
    m = np.stack([med[i][0] for i in uteis]); f = np.array([med[i][1] for i in uteis])
    # Pisos impedem que variações minúsculas de uma voz virem dois grupos.
    m = (m - m.mean(0)) / np.maximum(m.std(0), 1.)
    h = np.log2(f); h = (h - h.mean()) / max(h.std(), .12)
    m = np.column_stack([m, h * 4])
    peso = np.array([med[i][2] for i in uteis], float)
    r = agrupar(m, peso)
    if r is None or min(np.bincount(r[1])) < 2 or not separados(m, peso, r): return out
    tres = agrupar(m, peso, 3)
    if tres is not None and tres[0] < .55 * r[0] and separados(m, peso, tres): return out
    # O número do grupo é local à consulta, numerado pela ordem de ocorrência.
    grupos = {g: i for i, g in enumerate(dict.fromkeys(r[1]))}
    for i, g, folga in zip(uteis, r[1], r[2]):
        out[i].update(grupo=grupos[g], folga=round(float(folga), 3))
    return out


if __name__ == '__main__':
    if sys.argv[1:] == ['--stdin']:
        pedido = json.load(sys.stdin)
        out = analisar(io.BytesIO(base64.b64decode(pedido['wav'])), pedido['transcription'])
        json.dump(out, sys.stdout, ensure_ascii=False, allow_nan=False)
    else:
        wav, trans, saida = sys.argv[1:4]
        with open(trans, encoding='utf-8') as arquivo:
            out = analisar(wav, json.load(arquivo)['transcription'])
        with open(saida, 'w', encoding='utf-8') as arquivo:
            # Compatibilidade com a medição anterior (campo voz).
            json.dump([{'texto': l['texto'], 'voz': l['grupo'], 'folga': l['folga']} for l in out], arquivo, ensure_ascii=False)
