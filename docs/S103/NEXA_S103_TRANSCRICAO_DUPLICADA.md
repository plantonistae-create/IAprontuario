# Duplicidade de transcrição (Realtime × final) — mapa e arquitetura futura
## Mapa (código)
1. **Final**: `process-consultation` → `gpt-4o-transcribe` (US$0,006/min) sobre o áudio inteiro → texto de referência da documentação e da cópia "transcript_final".
2. **Ao vivo**: `realtime-call` abre uma sessão WebRTC `gpt-realtime-2.1-mini` só como transporte de transcrição (`create_response:false`) com `gpt-4o-mini-transcribe` (US$0,003/min) + tokens de áudio de entrada; alimenta o Radar. Se a sessão falha, fallback por *chunks* de 8 s (`mode=chunk`).
3. Os dois processam **o mesmo áudio**. Estimativa (premissa 600 tokens de áudio/min): Realtime ≈ US$0,009/min (mini 0,003 + áudio ≈0,006) contra final 0,006/min.
## O que NÃO foi feito
Nenhuma remoção. Sem benchmark de fidelidade (medicamentos, doses, unidades, negações, temporalidade, interlocutores) não se elimina a transcrição final, e o Radar precisa de texto ao vivo.
## Alternativas avaliadas (todas exigem benchmark antes)
| Opção | Efeito | Risco |
|---|---|---|
| Reutilizar o texto ao vivo como "pré-rascunho" da documentação e usar a final só para auditoria/amostra | −transcrição final | pior fidelidade de doses/negações; **proibido sem WER por categoria crítica** |
| Final com `gpt-4o-mini-transcribe` | −50% da final | idem |
| Chunks de 8 s no lugar do Realtime | tira tokens de áudio Realtime; mais chamadas de transcrição | latência maior |
| Transcrição ao vivo local/própria (Core ASR) | independência de provedor | depende do NEXA Core (Codex) — não tocado aqui |
## Arquitetura independente de provedor (proposta)
Interface única `TranscriptionProvider {live(stream)->events, final(audio)->text, usage()}` e `StructuringProvider`/`RadarProvider` com proveniência (`provider/model/model_version/pipeline_version` já gravados). Cada componente OpenAI pode ser trocado por adaptador do Core quando passar na comparação cega por categoria crítica. O contrato de dados Core v1 (views ASR/RADAR/CLINICAL/QUALITY) é o insumo dessa comparação.
