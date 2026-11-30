# NEXA S7.6 — consolidação do NEXA Core (REVIEW-ONLY)

Escopo: documento de arquitetura e requisitos. Não aplica SQL, não cria função, segredo ou flag, não exporta nada e não lê dado clínico real. **Gate C NO-GO 0/19.** Tudo marcado "proposta" não foi implementado nem testado. Direitos sobre dados, voz e fontes dependem de parecer jurídico que **não foi obtido**.

## 1. Arquitetura: coleta → preservação → revisão médica → exportação

| Etapa | O que existe hoje | Estado |
|---|---|---|
| Coleta local do áudio | Vault no navegador (`nexa-audio-checkpoint-p0.js`): AES-GCM por proprietário, chave não extraível no IndexedDB, AAD = dono\|atendimento\|sessão\|seq\|mime; piloto fechado por `APP_CONFIG.vaultPilot` (desligado) | em produção como código, **piloto desligado**; Windows/dispositivo físico NOT_RUN |
| Preservação remota do áudio | M3 `nexa_audio_backup` + Edge `audio-backup` v2, envelope por sessão, KMS (região atual: registro privado); `NEXA_AUDIO_BACKUP` ausente ⇒ 503 `AUDIO_BACKUP_DISABLED` | aplicado e implantado; **desligado**; dependências jurídicas/AWS abertas |
| Captura do registro assistencial | M2 `nexa_capture.records`: append-only, encadeada por digest (payload, parent, record); RLS forçada, sem SELECT para `authenticated`/`service_role` | aplicado; fronteira a preservar |
| Autoridade/acesso | M1 `assist_authority` (`get_my_capabilities`), M4 resumo admin só agregados e só admin ativo | aplicado |
| Revisão médica | A correção do médico é evidência do que ele aprovou (`physician_corrected`); **não** é revisão Core nem direito de uso | regra vigente no planejador offline |
| Elegibilidade e exportação | `experimental/nexa-core-capture-eligibility.V523.mjs` (puro, offline, não servido) + laboratórios S6.3/S6.4 em PostgreSQL descartável | só laboratório; integração hospedada **não existe** |

Princípios já impostos e testados no planejador offline: captura ≠ elegibilidade; saída de modelo/provedor nunca é rótulo (`machine_generated`, `training_ready=false`); só atestação humana nomeando o digest exato promove registro; cadeia sem atestação do servidor exporta nada; proveniência incompleta ou `unreported` bloqueia; direitos presentes, escopados, não expirados e não revogados; identidade nunca sai (pseudônimos com sal fornecido pelo chamador); áudio bruto nunca entra no planejador.

Contrato proposto para a exportação real (S6.2, ainda proposta): worker isolado com privilégio mínimo; snapshot MVCC único; envelope assinado (chave exclusiva, não a do backup AWS) com audiência, ambiente, nonce e expiração; fonte de direitos independente, deny por padrão, por tupla (dono, atendimento, head, tarefa, finalidade, modalidade), com revogação e revisão monotônica; desidentificação como derivado com digest e revisão humana vinculada; manifests separados ASR/documentação/Radar × avaliação/treinamento; divisão treino/avaliação por grupo protegido; revalidação dos direitos imediatamente antes da entrega.

## 2. Requisitos para substituir a API do ChatGPT (futuro)

Nada abaixo foi implementado. Cada item é critério de aceite antes de trocar o provedor em produção.

1. **Camada de provedor.** Interface única (transcrição, estruturação do prontuário, Radar) com adaptadores; o provedor ativo e a versão ficam na proveniência de cada registro (`provider`, `model`, `model_version`, `pipeline_version`). Desde o S7.5, a captura de proveniência usa `model_version||model||'unreported'`.
2. **Sem regressão clínica.** Comparação cega com o provedor atual em conjunto sintético e depois em conjunto autorizado: critérios por categoria (medicamento, dose, unidade, negação, número, exame), com a mesma regra já proposta no laboratório de bitrate: não perder, em líquido, nenhum token crítico; WER dentro de margem pré-fixada. Médico responsável decide; nada automático.
3. **Privacidade e hospedagem.** Onde o modelo roda (local, nuvem própria, terceiro), quem trata o dado, retenção zero ou contratada, região, subprocessadores, base legal. **Precisa de parecer jurídico/DPO; região dos EUA não presumida.**
4. **Licença e direitos.** Licença do modelo (uso comercial, saída, fine-tuning) e dos dados de treino do próprio NEXA; saída de provedor não vira rótulo de treino.
5. **Operação.** Latência, custo por consulta, limites de taxa, degradação graciosa (fallback para o provedor anterior), versionamento fixado, rollback.
6. **Segurança.** Segredos só no servidor, entrada/saída sem identificadores desnecessários, log sem conteúdo clínico.

## 3. Fluxo de treinamento e avaliação (somente sintético ou autorizado)

1. **Conjunto sintético versionado**: casos escritos/gerados sem paciente real, com rótulos por categoria crítica; digest e versão do gerador. O laboratório S6.3 já exercita seis manifests (ASR/documentação/Radar × avaliação/treinamento) com fixtures sintéticas.
2. **Avaliação primeiro**: baseline do provedor atual → candidato; relatório por categoria; sem treinamento nesta fase.
3. **Dados autorizados (futuro, bloqueado)**: exigem direito por tupla, desidentificação verificada por humano nomeado, revisão Core vinculada ao digest, finalidade `training` explícita (padrão = avaliação), sem áudio no planejador.
4. **Separação**: treino/avaliação divididos por grupo protegido (paciente/atendimento); relatórios sem IDs reais.
5. **Reprodutibilidade**: manifesto com contagem, versão da transformação, digest do JSONL; nenhuma exportação real autorizada.

## 4. Tarefas que avançam sem dados clínicos reais

- Gerador de casos sintéticos pt-BR com taxonomia de termos críticos e relatório de cobertura (amostra mínima ≥150 tokens críticos por categoria agregada; o corpus de bitrate tinha 124).
- Interface de provedor + adaptadores falsos determinísticos e testes de contrato; registro de proveniência obrigatório.
- Harness de avaliação (WER, recall por categoria, regra de não inferioridade) com ASR/LLM simulados; sem baixar modelo (download exige autorização com fonte, tamanho e hash).
- Continuação do laboratório S6.3/S6.4: worker isolado, assinatura Ed25519 com chave efêmera, revogação concorrente, desidentificação com derivado vinculado — tudo descartável.
- Materializar no repositório (PR próprio, S7.6) as cinco migrações já aplicadas.
- Revisão de segurança dos contratos antes de qualquer candidato hospedado.

## 5. Bloqueios (não dependem de código)
Parecer jurídico/DPO e direitos de dados, voz e fontes; custódia definitiva das chaves na nuvem (governança, plano e autenticação da conta — detalhes em registro privado); homologação física Windows; decisões de retenção e perfil por médico; Gate C NO-GO 0/19.
