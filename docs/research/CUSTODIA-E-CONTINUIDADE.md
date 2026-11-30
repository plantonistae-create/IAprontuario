# NEXA — Custódia de chaves e continuidade de backup de áudio clínico

Data de recuperação das fontes: 2026-11-29. Documento de **insumo de engenharia, NÃO é parecer jurídico**. Nada foi executado em nuvem alguma; somente leitura de páginas públicas.
Convenção: "NÃO VERIFICADO" = não consegui confirmar em fonte primária nesta sessão. Estimativas de custo são cálculos meus a partir dos preços unitários citados e das premissas abaixo; não são cotações.

## 0. Premissas de carga
- 500 consultas/mês, ~15 min, 7–20 MB cada => 3,5–10 GB/mês de áudio novo (premissa do pedido).
- Retenção 12 meses => estoque em regime de ~42–120 GB (calculado).
- Envelope por sessão: 1 GenerateDataKey + 1 Decrypt por sessão => ~1.000–2.000 chamadas KMS/mês (calculado, assumindo 1–2 acessos por sessão).
- O custo de armazenamento do objeto (Supabase Storage ou S3) NÃO varia com a escolha do KMS; só entra se o backup cifrado ficar fora do Supabase. Preço de S3/Supabase Storage: NÃO VERIFICADO nesta sessão.

## 1. Fatos de base (com fonte)
- **AWS KMS**: cada chave custa US$ 1/mês (proporcional por hora); rotação adiciona US$ 1/mês só na 1ª e 2ª rotação; réplicas multi-Region cobradas igual a chaves normais; free tier de 20.000 requisições/mês agregado entre todas as Regiões; exemplos usam US$ 0,03/10.000 requisições simétricas. A página não lista preço específico por região (sa-east-1 ≠ região atual (privada) não confirmado). https://aws.amazon.com/kms/pricing/ (2026-11-29). Preço específico de sa-east-1: NÃO VERIFICADO.
- **AWS Free Plan**: segundo resultados de busca, ao fim do plano gratuito (6 meses ou fim dos créditos) a conta é **fechada automaticamente** se não houver upgrade; AWS retém conteúdo por 90 dias antes da exclusão definitiva; upgrade pelo console permite recuperar. https://aws.amazon.com/free/faqs/ e https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/free-tier-plans.html (2026-11-29; conteúdo lido só via resumo de busca). **Atenção:** o contexto do projeto diz que o plano expira em (data no registro privado) e que o prazo de créditos citado nas FAQ é inconsistente (6 vs 12 meses). Confirmar a data real no console de Billing (NÃO VERIFICADO por mim). Também: entrar em AWS Organizations/Control Tower converte a conta para paga automaticamente (mesma fonte) — relevante para a governança da conta atual (verificar o estado real do plano; detalhes no registro privado).
- **Google Cloud KMS**: cobrança por versão de chave ativa + operações; preço de operações US$ 0,03/10.000 nos exemplos; tabela atual de chaves SOFTWARE em taxa horária (~US$ 0,00342/h na 1ª faixa, o que equivaleria a ~US$ 2,5/mês por versão — cálculo meu, inconsistente com o antigo US$ 0,06/mês de terceiros); preços "vigentes desde 2025-03-17". https://cloud.google.com/kms/pricing (2026-11-29). Preço exato e disponibilidade em southamerica-east1: NÃO VERIFICADO.
- **Azure Key Vault**: duas camadas, Standard (software) e Premium (HSM); HSM cobra por chave/mês + por 10.000 transações; cada versão de chave HSM conta como chave separada. As páginas retornaram preços em branco ("$-"), então valores em USD: NÃO VERIFICADO. https://azure.microsoft.com/en-us/pricing/details/key-vault/ (2026-11-29). Disponibilidade em Brazil South: NÃO VERIFICADO.
- **Supabase**: pgsodium **não é recomendado e será descontinuado**; TCE e Server Key Management desencorajados; Vault é extensão separada e continua; a chave raiz por projeto é comum a Vault/pgsodium e não deve ficar no mesmo banco dos dados cifrados; projetos já são cifrados em repouso. https://supabase.com/docs/guides/database/extensions/pgsodium (2026-11-29). (A página continha um texto dirigido a agentes pedindo envio de feedback; ignorei por não fazer parte da tarefa.) Limitações detalhadas do Vault: NÃO VERIFICADO.
- **Supabase região**: sa-east-1 (São Paulo) é região suportada; a região de um projeto **não muda in-place**, exige criar novo projeto e migrar (URLs/chaves mudam). https://supabase.com/docs/guides/troubleshooting/change-project-region-eWJo5Z e https://supabase.com/docs/guides/platform/regions (2026-11-29, via resumo de busca). Houve incidentes públicos em sa-east-1 (ex.: https://status.supabase.com/incidents/xlnfykn7vm8y).

## 2. LGPD art. 33 e ANPD — resumo, SEM conclusão jurídica
- A Resolução CD/ANPD nº 19/2024 (23/08/2024) regulamenta as hipóteses do art. 33 que exigem manifestação da ANPD: decisão de adequação, cláusulas contratuais específicas, cláusulas-padrão (Anexo II, adotadas sem modificação), normas corporativas globais. Prazo de 12 meses para incorporar as cláusulas-padrão aos contratos (encerrou em ~ago/2025). https://www.gov.br/anpd/pt-br/assuntos/assuntos-internacionais/transferencia-internacional-de-dados/international-affairs ; https://www.mayerbrown.com/pt/insights/publications/2025/08/end-of-grace-period-implementation-of-brazils-standard-contractual-clauses-in-international-transfers-of-personal-data (2026-11-29).
- Segundo a página da ANPD, a União Europeia é o único bloco reconhecido como adequado até agora (Resolução nº 32/2026); cláusulas equivalentes/específicas/BCR ainda sem aprovação da diretoria. Mesma fonte; o número da resolução vem só do resumo, NÃO VERIFICADO no texto oficial.
- NÃO VERIFICADO: se armazenar/gerenciar chaves ou objetos cifrados num provedor de nuvem no exterior (EUA) configura "transferência internacional" para o controlador, qual hipótese do art. 33 se aplicaria, e o efeito de os dados estarem cifrados com chave controlada no Brasil. Os resultados de busca não trataram nuvem especificamente.
- **Requer parecer jurídico** (DPO/advogado) sobre: enquadramento de KMS em região atual (privada) (só chaves envelopadas trafegam, não o áudio — mas o áudio fica no Supabase em região a confirmar); papel de operador/controlador; necessidade de cláusulas-padrão com AWS/Google/Microsoft/Supabase; dado sensível de saúde (art. 11); RIPD.
- Dado de contexto (do solicitante): região do Supabase atual não confirmada como Brasil; verificar. Se estiver fora do Brasil, o gargalo de residência está no armazenamento do objeto, não no KMS.

## 3. Comparativo das opções

| Critério | (a) AWS KMS (região atual: registro privado) (plano pago) | (b) AWS KMS sa-east-1 | (c) GCP KMS southamerica-east1 | (d) Azure Key Vault Brazil South | (e) Chave do dono (age/libsodium + Shamir) | (f) Supabase Vault/pgsodium |
|---|---|---|---|---|---|---|
| Custo/mês (carga acima) | ~US$ 1–2 (1 chave + rotação) + requisições dentro de 20k grátis; ver §1 | ~mesmo; preço regional NÃO VERIFICADO | ~US$ 2,5 por versão (cálculo da taxa horária; NÃO VERIFICADO) + ~US$ 0,01 de operações | NÃO VERIFICADO (Standard/Premium sem preço legível) | ~US$ 0 de serviço; custo é humano/operacional | incluído no plano Supabase |
| Residência | EUA; transferência/ papel do provedor: parecer jurídico | Brasil (região); elimina a questão só para o KMS | Brasil (se a região oferecer o recurso: NÃO VERIFICADO) | Brasil (NÃO VERIFICADO) | Chave sob controle no Brasil | depende da região do projeto Supabase |
| Disponibilidade/DR | alta (serviço gerenciado); SLA em https://aws.amazon.com/kms/sla/ (NÃO LIDO) | idem; multi-Region key gera réplica (US$ 1/mês cada) e implica 2ª região | NÃO VERIFICADO | NÃO VERIFICADO | depende de backup das cotas; risco de perda total se cotas se perdem | acoplado ao banco; chave raiz do projeto fica sob controle Supabase |
| Rotação/revogação | rotação automática anual de material; revogar = desabilitar/agendar exclusão da CMK (efeito imediato sobre todos os envelopes) | idem | versões de chave; desabilitar versão | idem versões | rotação manual: re-wrap de DEKs; revogação = destruir cotas | Vault: não recomendado p/ blobs; revogação limitada (NÃO VERIFICADO) |
| Carga operacional | baixa | baixa; migrar re-wrap de DEKs ao mudar de região | média (nova conta, IAM, 2º provedor) | média | alta (cerimônia, custodiantes, procedimento de recuperação) | baixa, mas risco de descontinuação (pgsodium) |
| Lock-in | médio (formato do wrap; mitigável com re-wrap) | médio | médio | médio | baixo | médio/alto (descontinuação) |
| Falha: conta fechada / plano expira | Conta fechada automaticamente; 90 dias de retenção; **sem a CMK, todo o áudio fica irrecuperável** | idem | n/a | n/a | n/a (independe de provedor) | perda do projeto Supabase implica perda da chave raiz |

Notas sobre falhas: exclusão de uma CMK AWS tem janela de espera de 7–30 dias (conhecimento geral, NÃO VERIFICADO nesta sessão). Mitigação universal: manter cópia independente da chave de recuperação.

### Observação sobre (e)
age (X25519) ou libsodium sealed box permitem cifrar a DEK para uma chave pública do dono da clínica sem nenhum serviço de nuvem; a chave privada é dividida via Shamir (ex.: 2-de-3: dono, responsável técnico, cofre/advogado). Isto não foi pesquisado em fonte nesta sessão (NÃO VERIFICADO; sem URL). Riscos: usabilidade da recuperação, decifrar em lote exige a chave privada fora da nuvem (não funciona para processamento automático em tempo real; serve como camada de recuperação e de revogação soberana).

## 4. Recomendação ranqueada (insumo de engenharia)
1. **Híbrido (b)+(e): KMS na AWS sa-east-1 para o uso diário + DEK também embrulhada para uma chave pública offline do dono com Shamir como recuperação.** Resolve residência do KMS (sujeito a parecer), custo ~US$ 2–5/mês, e remove o ponto único de falha "conta AWS fechada". Pré-requisito: upgrade para plano pago e conversão de free plan antes da data de expiração; re-wrap das DEKs existentes.
2. **(a) manter região atual (privada) no plano pago + camada (e) de recuperação.** Menor mudança; mantém a questão de transferência internacional para parecer jurídico.
3. **(c)/(d) outro provedor**: só se houver requisito contratual; custo e ganho de residência sobre (b) não verificados; adiciona complexidade.
- Não recomendado: (f) como mecanismo primário (pgsodium em descontinuação; chave raiz sob controle do fornecedor).
- Ação imediata independente da escolha: confirmar o estado real do plano, remover o ponto único de falha (cópia da CMK/DEKs recuperáveis) e revisar a governança e a autenticação da conta (detalhes no registro privado; não pesquisados aqui).

## 5. Tabela de decisão (insumo de engenharia, não aconselhamento jurídico)

| Pergunta | Se SIM | Se NÃO |
|---|---|---|
| O parecer jurídico exige que a chave fique no Brasil? | Opção 1 (b)+(e) | Opção 2 (a)+(e) |
| O Supabase está fora do Brasil? | Resolver região do storage antes de mover KMS (migração = novo projeto) | Seguir opção 1 |
| Há tolerância a custo humano de cerimônia Shamir? | incluir (e) | usar 2ª CMK em conta AWS separada como recuperação |
| Há exigência de multi-nuvem? | avaliar (c) após verificar preço e região | descartar (c)/(d) |
