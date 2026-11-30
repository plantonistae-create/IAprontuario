# NEXA S7.5 — recuperação do S4, estado técnico e candidato desktop (2026-11-28)
Gate C **NO-GO 0/19**. Sem push/merge/deploy; nada alterado no Supabase/AWS; nenhuma ativação clínica. Base: HEAD local 6481cfd (S7.4) → candidato `local/nexa-s75-desktop-candidate`.

## 1. Estado hospedado confirmado (informado pelo ChatGPT; não verificado por mim)
M1 `20261127124745` · M2 `20261127124810` · M3 `20261127124826` · M4 Admin Preservation `20261127210800` · M4 Active Admin `20261127212912` (a `…112912` **não** usar). Edge: `audio-backup` v2 + 4 funções; AWS KMS (região atual: registro privado); segredos AWS no Supabase; `NEXA_AUDIO_BACKUP` ausente (503). Deriva: `main` não tem esses arquivos em `supabase/migrations` (ver S74-M4-RECONCILIACAO).

## 2. Recuperação do S4
Ver `~/Documents/NEXA/S4-RECUPERADO/RECOVERY.md`: 21 arquivos de `labs/nexa-v537/s4` + labs V5.20–V5.37 recuperados do transcript por reexecução isolada; 51 testes do S4 passam; saídas originais de provisionamento, K1-A, K1-B e E1 preservadas com origem; **não recuperados**: `e1-baseline.PRE-DEPLOY.json`, JSONs de relatório como arquivo, resultados do laboratório de bitrate, hashes de commits. Nada reconstruído à mão; nenhuma credencial restaurada ou gerada; nenhuma operação AWS repetida.

## 3. Preservação remota e NEXA Core — estado técnico
- **Preservação remota (desligada):** KMS custodiando chave de envelope v2 (AAD vinculado a dono/encontro/sessão/sequência); janela K1-B restrita provada (A permitido, não listado recusado antes de KMS/storage); E1 52/52; M2 (captura) e M3 (backup) aplicadas; M4 (resumo administrativo, só agregados, exige admin ativo) aplicada. Faltam: parecer jurídico (região do tratamento), conta AWS própria/plano pago (detalhes de plano, governança e autenticação da conta no registro privado), orçamento/alerta, latência KMS×Supabase, retenção, flags `remotePreservation`/`assistAuthority`.
- **NEXA Core (offline, sem dado real):** exportador `experimental/nexa-core-capture-eligibility.V523.mjs` — elegibilidade só com direitos assinados, cadeia atestada pelo servidor e PII limpa; saída de provedor nunca vira rótulo; versão S6 usa cadeia **assinada** (mais forte que a da main). Laboratórios S6.3/S6.4 (PostgreSQL 16, aquisição ≠ verificação, famílias de dataset, prazo da prova ≤ 15 s). **Nada exportado, nenhum dado real lido.** A branch S7 contém trabalho S6 que **não está na main**.

## 4. Candidato desktop
`local/nexa-s75-desktop-candidate` = S7.4 + a única linha de proveniência da `main` (`model_version||payload.model||'unreported'`). Resultado: `index.html` agora **byte-idêntico** a `main`/produção (sha c56bcf94…); vault/fila/storage/capture/adaptadores já eram idênticos. As outras 4 diferenças da main (export de elegibilidade e 3 testes) são versões **mais antigas** que as do S6: mantidas as do S6. O candidato **não muda o frontend servido**: o piloto continua sendo uma decisão de **flags** (`vaultPilot.enabled` + hash do usuário) em PR próprio — portão já existente: sha256(uid) listado + perfil ativo com acesso clínico + sessão autenticada + chave de desligamento por aparelho (`nexa.vaultPilot.off`).
Verificado neste candidato: `npm test` 592/0; e2e vault (14), preservação-app, retenção e multidispositivo PASS em Chromium+WebKit (Playwright 1.62.1); autoteste desktop e fechamento abrupto (Mac, Chrome real) já registrados no S7.4. **NÃO executados:** Windows, PowerShell, Safari/Edge reais.
Executor Windows preservado: `~/Documents/NEXA/NEXA-S73-WINDOWS-EXECUTOR.zip` (sha256 d26db230…) e `labs/nexa-s73/`.

## 5. Computador compartilhado — segurança e recuperação (revisão)
| Risco | Situação no código | Mitigação / decisão |
|---|---|---|
| Dado local sobrevive ao logout | Vault não apaga nada no logout (por desenho, para recuperar); logout só chama `preserve('logout')` | **Perfil de navegador individual por médico** (ou perfil Windows individual). Nunca contas diferentes no mesmo perfil sem política |
| Isolamento entre usuários no mesmo perfil | AAD e chave AES-GCM por `ownerId`; B não lista/recupera/anexa/purga sessão de A (e2e Chromium+WebKit) | Vale na aplicação; **não** protege contra quem controla o perfil/console do navegador (chave não extraível, mas utilizável por script da mesma origem) |
| Chave junto do dado | Chave no mesmo IndexedDB | Risco aceito só com disco cifrado (BitLocker) e conta Windows protegida; sem isso, não ligar |
| Perda/limpeza do perfil | Dados locais perdidos; `persist()` pode ser negado (observado `false`) | Backup remoto fora do piloto → perda = perda do áudio. Aviso ao médico; política de TI para **não** limpar dados ao sair |
| Políticas institucionais | Executor lista as políticas (somente leitura) | `ClearBrowsingDataOnExit`, bloqueio de microfone/IndexedDB, InPrivate forçado, VDI/perfil efêmero = bloqueio naquela máquina |
| Troca rápida de usuário/bloqueio de tela | Gravação em segundo plano não comprovada em Windows real | M02 do executor; aviso de não bloquear a tela durante consulta |
| Sessão parcial parece completa | Marcada `finalized=false`/parcial; nunca declarada completa (testado) | Manter texto “parcial” na UI |
| Chaves/segredos locais | Nenhum segredo AWS no cliente | OK |
Recuperação: sessão parcial recuperável no mesmo perfil/origem via oferta de restauração (e2e); outra máquina só com backup remoto (desligado).

## 6. Pendências e próxima autorização
1. **Windows físico** com Edge e Chrome: rodar `RUN-NEXA-S73.cmd`, devolver o JSON (A3–A6, B1–B2 do checklist).
2. Decisões do dono: retenção, perfil individual/BitLocker, parecer jurídico/DPO, plano AWS.
3. PR (com autorização própria) para: materializar as 5 migrações no repositório; trazer o trabalho S6 revisado; depois flags do piloto.
4. Reconferência dos hashes servidos e E1 após qualquer publicação.
**Próxima autorização estritamente necessária:** execução do executor em Windows da unidade. Push/merge/PR e piloto exigem pedidos próprios.
