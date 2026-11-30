# NEXA S7.8 — preservação remota e continuidade (revisão)
Sem nenhuma ação hospedada. Fontes: código/relatórios do repositório e `docs/research/CUSTODIA-E-CONTINUIDADE.md` (pesquisa web; muitos preços/regiões **NÃO VERIFICADO**). Backup remoto de produção: **desligado** (`NEXA_AUDIO_BACKUP` ausente ⇒ 503 `AUDIO_BACKUP_DISABLED`). Gate C NO-GO 0/19.

## Arquitetura vigente (homologada só em escopo sintético)
Áudio → cofre local (AES-GCM) → fila → Edge `audio-backup` v2 → envelope por sessão cifrado, chave embrulhada por AWS KMS (região atual: registro privado) → objetos/manifestos no Supabase (M3), chunks e manifesto imutáveis, integridade por digest; recuperação em segundo dispositivo testada (K1-B/E1 sintético; parte das evidências originais recuperada da transcrição, parte perdida).

## Avaliação por critério
| Critério | Situação | Risco |
|---|---|---|
| Criptografia | envelope por sessão, AES-GCM, AAD com dono/atendimento/seq | baixo |
| Custódia da chave | **uma** conta de nuvem (plano, governança e autenticação da conta — detalhes em registro privado). Conta fechada ⇒ KMS some ⇒ áudio **irrecuperável** | **alto** |
| Separação de funções | função Edge com chave de serviço limitada; admin só vê agregados (M4) | médio |
| Falha de upload / repetição | fila persistente, idempotência por digest (testado) | baixo |
| Recuperação multidispositivo | testada em sintético; produção desligada | médio |
| Integridade | manifesto + digest por trecho; verificação byte a byte no E1 | baixo |
| Revogação | revoga acesso do usuário; **não** revoga chave já embrulhada sem rotação | médio |
| Região/LGPD | KMS nos EUA vs Supabase em outra região; transferência internacional exige parecer | **bloqueio jurídico** |
| Custo | estimativa na pesquisa (US$ 2–5/mês de KMS) — **NÃO VERIFICADO** | baixo |
| Monitoramento | alerta de orçamento sem e-mail definido | médio |
| Retenção/exclusão | **não decidida**; tabelas imutáveis por desenho (exclusão controlada precisa de desenho próprio e base legal) | **decisão do dono** |

## Alternativas (resumo; detalhes e fontes na pesquisa)
1. **Recomendada pela pesquisa:** KMS AWS em sa-east-1 + cópia da chave de cada sessão embrulhada para chave offline do dono (custódia dividida) — elimina o ponto único; custo baixo; requer migração de chave/região (trabalho de engenharia + autorização).
2. Manter a região atual em plano pago + mesma camada de recuperação, **se** o parecer jurídico permitir.
3. Google/Azure só por exigência: preços/regiões não verificados.
4. Não usar Supabase Vault/pgsodium como mecanismo primário (descontinuação anunciada — verificar).
**Pré-requisitos não técnicos:** parecer jurídico/DPO, plano pago ou conta própria, autenticação forte na conta raiz, e-mail de alerta, decisão de retenção.
**Trabalho técnico independente que pode avançar offline:** envelope com destinatário adicional (recuperação offline), teste de restauração a partir da chave do dono, rotação de chave em laboratório sintético.
