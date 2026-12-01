# NEXA S9.4 — contrato mínimo de persistência remota versionada (PROPOSTA; nada aplicado)

Escopo: somente texto (original, revisões, correções, proveniência). Sem áudio. Nenhuma migração hospedada, deploy ou ativação. `remotePreservation=false`, piloto desligado, `trainingAuthorized=false`, Gate C NO-GO 0/19 permanecem.

## 1. Conclusão curta
**Não é preciso criar tabela, bucket ou migração.** A migração M2 já aplicada (`20261127124810_nexa_v534_m2_capture.sql`, schema `nexa_capture`) implementa o contrato: cadeia append-only por (dono, atendimento), RLS forçada sem SELECT direto, ACK só após commit, readback e verificação por RPC, idempotência por compare-and-swap de `seq`. O que falta é (a) ligar o cliente a esse transporte quando autorizado e (b) cumprir a pré-condição de grant `assistance` (M1). Status hospedado de M2 lido em sessões anteriores (somente leitura); **não revalidado nesta execução**.

## 2. Mapeamento requisito → mecanismo existente
| Requisito | Mecanismo (M2) | Evidência no repositório |
|---|---|---|
| Original da transcrição | `kind=transcript_provisional` / `transcript_final` (payload com texto + digest) | cliente: `nexaCaptureProvisional`, `nexa-transcript-v524.js` |
| Revisões versionadas | `transcript_corrected` encadeada por `base_digest`, `previous_digest`, `corrected_digest`, `version` | `nexa-transcript-v524.js:32` |
| Correções médicas | `physician_edit` (`before_digest`/`after_digest`, `fields`; `physician_review:true` só no clique explícito "Salvar revisão"; S9.4 adiciona `trigger`/`server_confirmed:false` em capturas por hidden/pagehide) | `index.html` `nexaCaptureFields/Review` |
| Proveniência | `kind=provenance`, o servidor RECUSA sem `provider`,`model`,`model_version`,`pipeline_version` (`PROVENANCE_INCOMPLETE`) | M2 `append` |
| RLS | `ENABLE`+`FORCE ROW LEVEL SECURITY`; `REVOKE ALL` de PUBLIC/anon/authenticated/service_role na tabela; acesso só por 4 wrappers `public.nexa_capture_*` (SECURITY DEFINER, dono = `nexa_assist.me()`) | M2 linhas 17-19, 71-78 |
| ACK durável | `append` devolve `appended:true` + `record_digest` somente após o `INSERT` na mesma transação; o cliente só marca "preservado remotamente" com esse retorno | M2 `append` |
| Readback | `nexa_capture_read_chain` (dono) + `nexa_capture_verify_chain` (recalcula `payload_digest`, `parent_digest`, `record_digest`) | M2 |
| Idempotência | `p_expected_seq` com CAS: repetição do mesmo (kind,digest) → `duplicate:true` com o mesmo `record_digest`; conflito → `SEQUENCE_CONFLICT` + `next_seq`; trigger `records_immutable` bloqueia UPDATE/DELETE; lock advisory por dono+atendimento | M2 |
| Falha parcial / retentativa | cliente: fila local cifrada (`nexa-capture-v516.js`) reenvia o mesmo `seq`; resposta `duplicate` encerra o item; `SEQUENCE_CONFLICT` reancora no `next_seq` | S9.1 |
| Imutabilidade/isolamento | A/B por `owner_id`; trigger de imutabilidade; limite `pg_column_size(payload) <= 262144` | M2 |

## 3. Lacunas e decisões do proprietário (nenhuma é código nesta execução)
1. **Pré-condição**: `append` exige grant `assistance` vivo (`nexa_assist.live_grant`, M1). Sem `assistAuthority` ativo o servidor responde `ASSISTANCE_GRANT_REQUIRED`. Ativar autoridade é decisão separada (hoje `NEXA_AUTHORITY_STRICT` desligado).
2. **Ligação do cliente**: `APP_CONFIG.remotePreservation=true` troca o transporte local-only pelo remoto; isso é uma ativação e depende de H2/H3 (autorização).
3. **Tamanho**: 256 KB por registro; texto de consulta típica cabe. Registro maior deve ser recusado e reportado (já existe aviso `storage_failed` do S9.3 no local).
4. **Vínculo semântico**: o servidor não valida que `previous_digest` aponta para registro existente (apenas a cadeia por seq/digest). O cliente impõe; endurecer no servidor exigiria migração nova (NÃO proposta aqui).
5. **Custo de armazenamento**: estimativa, não verificada — `consultation_history` hoje 615 linhas/3,2 MB (≈5 KB/linha); capturas com texto completo por atendimento seriam da ordem de dezenas de KB. Cota/plano do Supabase **não é legível** pelo CLI usado; meta R$ 0 não está garantida até checar a cota no painel pelo proprietário.
6. **Retenção/LGPD**: o registro é imutável e RLS-forçado; exclusão a pedido do titular exigiria procedimento administrativo fora do `authenticated` (não definido). Parecer jurídico/DPO pendente.

## 4. Plano de validação (somente com autorização; contas sintéticas `s93-test-*`)
Seguir `scripts/s93-hosted-validation.mjs` (dry-run por padrão): auth A/B, `append` x2 do mesmo seq (duplicate), conflito de seq, `read_chain` readback com comparação de hash, `verify_chain`, isolamento A/B (B recebe `[]`), recusa de provenance incompleta, falha parcial (rede cortada entre append e ACK → retry idempotente). Limpeza: registros são imutáveis; por isso a validação deve usar encounter ids sintéticos descartáveis e **não prevê deleção** — decisão do proprietário se aceita resíduo sintético imutável.
