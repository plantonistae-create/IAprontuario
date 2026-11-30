# NEXA S7.3 — homologação desktop e preparação para liberação (sintético)
Gate C: **NO-GO 0/19**. Nenhum merge, deploy, piloto, backup remoto, retenção ou exportação. Produção intacta: `main` = 6394e56 (conferido via API; nada publicado por mim). Hashes conferidos contra o servido: `sw.js` e `nexa-ui-v3.js` do checkout S7 são idênticos; o `index.html` do checkout (base S6/S7) **difere** do servido (`8ca07de8…` vs `c56bcf94…`) — esperado por ser outra base, não investigado.

## 1. Checkpoint e preservação
- Repositório do Codex (S7.1/S7.2): `/private/tmp/nexa-s72.pzlC0mzt/repo`, branch `local/nexa-s72`, HEAD `d64b4ed` + 1 alteração não commitada (correção do painel). Evidências, scripts e o diff foram preservados em `~/Documents/NEXA/S72-EVIDENCIAS-CODEX/` (diff sha256 `eed8529b…`).
- S7.3 (esta etapa): branch local `local/nexa-s73` (cópia do checkout acima), commit `f96de53` = correção do painel S7.1 (recibo duplicado verificado pelo vault, sem digest) + executor desktop. Nada enviado ao GitHub.
- Laboratório anterior encerrado: servidor `labs/nexa-s71` parado; CA temporária “NEXA S7.2 Synthetic Lab CA” **removida das configurações de confiança e do chaveiro**; chaves privadas do laboratório apagadas (`server.key`, `lab-ca.pem`, `leaf.cnf`, `server.pem`, `server.csr`). Verificado: `dump-trust-settings` sem entradas, `find-certificate` vazio.

## 2. Evidência S7.2 (herdada, não repetida)
Safari real no Mac, 9/9 no escopo observado (Codex): preservação, recuperação parcial, isolamento A/B e idempotência. **Não comprovados**: continuidade sonora durante bloqueio de tela e audibilidade por escuta humana. WebKit do Playwright **não** é Safari real.

## 3. O que foi executado nesta etapa
| Item | Resultado | Natureza |
|---|---|---|
| Suíte unitária `npm test` (script completo, Node 24) | 592 testes, 0 falhas, saída 0 | automatizado |
| E2E vault resiliência (Chromium) | 7/7 PASS (abrupt close ×6, adulteração, quota, troca de usuário, 10 consultas, offline, bloqueio simulado) | emulado |
| E2E retenção (Chromium + WebKit) | 5/5 + 5/5 PASS | emulado |
| E2E multidispositivo (Chromium + WebKit) | PASS | emulado, adaptador stub |
| E2E preservação app (Chromium) | PASS | emulado |
| E2E vault resiliência e preservação app no **WebKit** | **NOT_RUN** | o WebKit instalado (26.x) é incompatível com o Playwright 1.57 disponível: fechar uma página derruba o contexto (reproduzido em script isolado). Não é defeito do produto; exige Playwright 1.62.1 + navegadores (download não autorizado) |
| Autoteste desktop novo (A01–A09, `labs/nexa-s73`) em Chromium, WebKit e **Google Chrome 158 real (macOS)** | 8 PASS + 1 INFO em cada | automático; Mac, não Windows |
| Guardas estáticas do executor (`nexa-s73-desktop-executor.test.mjs`) | 4/4 | só verifica o que o script PODE fazer |
| Executor PowerShell (Windows) | **NOT_RUN** | sem Windows nem PowerShell aqui; só revisão estática |
Achado do autoteste: no WebKit o MediaRecorder entrega ~1 trecho em 8 s (Chromium: 8). Não afeta Chrome/Edge; reforça que Safari tem granularidade de recuperação pior.

## 4. Homologação Windows Chrome/Edge — executor único
Pacote `NEXA-S73-WINDOWS-EXECUTOR.zip` (README_PT.txt dentro). Uma pessoa: extrai, duplo clique em `RUN-NEXA-S73.cmd`. O script verifica SHA-256 dos 2 arquivos servidos, abre Edge e Chrome com **perfil temporário**, roda A01–A09 sozinho (~1 min por navegador) e conduz 4 passos manuais: **M01** microfone real (sinal RMS + escuta humana confirmada), **M02** bloqueio Win+L (intervalo entre trechos medido), **M03** queda real de rede (só PASS se eventos offline forem observados), **M04** fechamento abrupto do navegador + reabertura e verificação do prefixo. Registra versão do navegador/Windows, RAM, disco livre, domínio e **políticas de navegador** (somente leitura). Gera um JSON em `S73-RESULT\`. Sem rede externa (escuta só 127.0.0.1), sem admin, sem alterar registro/política.

## 5. Riscos de computadores compartilhados e restrições institucionais
- **Perfil do navegador = fronteira**: o vault usa IndexedDB por origem; a chave AES-GCM não extraível fica no mesmo perfil. Quem usa o mesmo perfil do Windows/navegador acessa os dados locais do médico anterior no mesmo aparelho. O isolamento A/B do vault vale entre `ownerId` na aplicação, não entre pessoas no mesmo perfil. Exigência: um perfil/conta Windows por médico, ou logout que ofereça purga (hoje: sem “logout-wipe”).
- **Políticas que quebram o fluxo**: limpar dados ao sair (`ClearBrowsingDataOnExit`, `DefaultCookiesSetting=2`), bloqueio de microfone (`AudioCaptureAllowed`, `DefaultMediaStreamSetting`), `IncognitoModeAvailability`, bloqueio de armazenamento/IndexedDB, proxies com inspeção TLS, perfis efêmeros (VDI/quiosque). O executor lista o que existir; qualquer valor restritivo vira bloqueio do piloto naquela máquina.
- **Cota/armazenamento**: ~57 MB/h a 128 kbps; sem purga automática a cota se esgota em semanas; Safari ≤1 GB no WebKit testado. Medir cota e disco livre por máquina (A07 + relatório).
- **Suspensão do SO / bloqueio de tela**: política de energia pode suspender a gravação; só M02 em Windows real responde. Avisar o médico.
- **Troca rápida de usuário do Windows** e RDP/VDI: microfone redirecionado muda permissões; homologar no ambiente real da unidade.
- **Extensões/antivírus** que interceptam MediaRecorder/IndexedDB: o executor desabilita extensões do perfil temporário, então NÃO as detecta; repetir no perfil real do médico (pendência).

## 6. Prontidão da custódia remota (sem ativar)
Pronto e provado em dados sintéticos (S4): KMS AWS (região atual: registro privado), envelope v2, handler com janela, K1-A 12/12, K1-B 19/19, E1 52/52, interruptor desligado (503). **Falta**: aplicar M4 (autorização própria); decisão sobre conta própria/plano pago (plano grátis vence (data no registro privado); governança e autenticação da conta (registro privado)); parecer jurídico sobre a região do tratamento (não assumido); orçamento/alerta; latência KMS Ohio×Montreal; política de retenção; ligar `remotePreservation`/`assistAuthority`. O piloto desktop **não depende** da custódia remota: opera com vault local (risco: perda do computador/perfil = perda do áudio local).

## 7. Critérios objetivos — piloto assistencial individual desktop
Todos obrigatórios; qualquer FAIL/NOT_RUN bloqueia:
1. JSON do executor com **Edge e Chrome em Windows real da unidade**: A01–A09 sem FAIL; M01 `PASS` + `M01H` (escuta humana), M03 com eventos offline, M04 recuperado ≥ (confirmados−1) trechos e `finalized=false`; M02 executado com bloqueio observado e lacuna registrada.
2. Políticas institucionais: nenhuma restritiva (limpar ao sair, mic bloqueado, IndexedDB bloqueado); cota ≥ 1 GB e disco livre ≥ 10 GB; perfil Windows individual (ou compromisso escrito de perfil por médico).
3. Decisão do dono sobre retenção/purga local e aviso de bloqueio de tela; sem exclusão automática ligada sem verificação remota.
4. Gate C de produção resolvido item a item (hoje 0/19) e parecer jurídico/DPO do tratamento de áudio em computador compartilhado.
5. Um médico, uma unidade, consultas com consentimento real **somente após** autorização expressa do dono; sem backup remoto, sem exportação, sem IA paga fora do escopo aprovado; plano de rollback (PR revert; áudio local permanece).
6. Evidência de produção: hashes servidos conferidos após qualquer publicação; E1 52/52.

## 8. Progresso por etapa (honesto)
- Checkpoint/preservação e encerramento do laboratório: 100%.
- Consolidação S7.2 + correção do painel: 90% (commit local; falta empurrar/revisar; escuta humana e bloqueio real pendentes).
- Regressões desktop automatizadas: 75% (unit 100%, Chromium 100%, WebKit parcial por incompatibilidade de harness, Chrome real/Mac 100% no autoteste).
- Homologação Windows Chrome/Edge: 35% (executor pronto e protegido por testes estáticos; execução real NOT_RUN).
- Riscos institucionais/compartilhado: 70% (levantamento feito; dependem das políticas da unidade).
- Custódia remota (avaliação): 80%; ativação 0% (proibido).
- Critérios de piloto: 100% definidos, 0% cumpridos.
