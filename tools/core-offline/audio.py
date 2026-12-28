"""Áudio inventado, com vozes já instaladas. WAV mono PCM de 16 kHz."""
import json
import subprocess
import sys
import wave
from pathlib import Path

entrada, destino, medico, paciente = sys.argv[1:5]
acompanhante = sys.argv[5] if len(sys.argv) > 5 else "Felipe"
falas = json.loads(Path(entrada).read_text(encoding='utf-8'))
papeis = {f['quem'] for f in falas}
terceira = 'paciente' in papeis and bool(papeis & {'mãe', 'acompanhante'})
por_papel = {'médico': medico, 'paciente': paciente, 'mãe': acompanhante if terceira else paciente,
             'acompanhante': acompanhante if terceira else paciente}
destino = Path(destino)
vozes = subprocess.check_output(['/usr/bin/say', '-v', '?'], text=True)
for voz in {por_papel[p] for p in papeis}:
    # O macOS lista "Nome  pt_BR" ou "Nome (Portuguese (Brazil)) pt_BR".
    if not any(linha.startswith(voz + ' ') and ' pt_BR ' in linha.split('#')[0] + ' ' for linha in vozes.splitlines()):
        sys.exit(f'Voz brasileira local ausente: {voz}. Escolha uma voz já instalada.')
if len({por_papel[p] for p in papeis}) < len({'acompanhante' if p == 'mãe' else p for p in papeis}):
    sys.exit('Escolha vozes diferentes para o médico, paciente e acompanhante presentes.')
with wave.open(str(destino), 'wb') as final:
    final.setparams((1, 2, 16000, 0, 'NONE', 'not compressed'))
    for i, fala in enumerate(falas):
        aiff = destino.parent / f'fala-{i}.aiff'
        wav = aiff.with_suffix('.wav')
        voz = por_papel[fala['quem']]
        # stdin evita interpretar a fala como uma opção do comando.
        subprocess.run(['/usr/bin/say', '-v', voz, '-o', str(aiff)], input=fala['texto'], text=True, check=True)
        subprocess.run(['/usr/bin/afconvert', '-f', 'WAVE', '-d', 'LEI16@16000', '-c', '1',
                        str(aiff), str(wav)], check=True)
        with wave.open(str(wav), 'rb') as parte:
            if (parte.getnchannels(), parte.getsampwidth(), parte.getframerate()) != (1, 2, 16000):
                sys.exit('Formato de áudio diferente do esperado.')
            final.writeframes(parte.readframes(parte.getnframes()))
        final.writeframes(b'\0' * 16000)  # pausa de meio segundo
        aiff.unlink()
        wav.unlink()
