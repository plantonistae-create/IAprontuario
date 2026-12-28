# Gerador local de casos sintéticos (28/12/2026)

## Como usar no Mac

1. No Finder, abra `tools/core-licoes` e dê dois cliques em **Abrir gerador.command**. Mantenha a janela do Terminal aberta. O endereço local abre no navegador.
2. Escreva uma lição curta, sem dados de pessoas reais. Escolha de 1 a 10 variações (padrão 5). Gere os casos. A checagem de nomes, CPF, telefone, datas completas, endereços e hospitais é heurística e **não garante anonimato**.
3. Aguarde o modelo aberto Qwen3-8B-4bit local. Ele é iniciado sob demanda, com uma geração por vez e limite de cinco minutos por rodada. Cancelar encerra o processo. Se o ambiente estiver ausente, a tela informa a localização esperada.
4. Leia cada conversa e prontuário lado a lado. Os campos são editáveis. Os alertas vêm de `ajustar`, `revisar` e `negativas` do texto local. Mesmo sem alertas, confira tudo. Use **Aprovar**, **Corrigir e aprovar** ou **Descartar**. Fora dos campos de edição, A aprova e D descarta.
5. Para sair, encerre o Terminal com Ctrl+C. Casos aguardando decisão ainda ficam em memória e somem ao encerrar; uma decisão guardada permanece no arquivo.

Alternativa no Terminal, a partir da raiz do repositório:

```sh
node tools/core-licoes/servidor.mjs --abrir
node tools/core-licoes/servidor.mjs --pasta "$HOME/Documents/NEXA/outra-pasta" --abrir
```

O atalho usa um Node já instalado (incluindo `/tmp/nbin/node`, se disponível). O Python deve estar em `~/nexa-core-lab/.venv/bin/python`, com `mlx_lm`, e o modelo em `~/nexa-core-lab/models/qwen3-8b-4bit`. A execução usa a pasta local do modelo e configura o ambiente para operação offline. Nenhuma instalação ou download é iniciado.

## Guarda e limites

- O servidor escuta exclusivamente em 127.0.0.1, com porta escolhida pelo sistema e um token aleatório no caminho da URL. Valida Host, Origin quando presente e exige Origin local nos pedidos de alteração. Não compartilhe o endereço.
- As decisões acrescentam linhas em `~/Documents/NEXA/licoes/casos.jsonl` (ou na pasta escolhida). A pasta precisa ficar fora do repositório. Cada linha tem esquema `nexa-core-licoes/1`, lição, modelo aberto, versão, instrução, data, revisor `medico`, situação e versões original, ajustada e, quando aprovada, a versão do médico. O descarte guarda as propostas sem atribuir aprovação nem guardar edições descartadas.
- A impressão SHA-256 é calculada sobre o JSON UTF-8 da linha antes de acrescentar `impressao_sha256`. Alterações podem ser detectadas recalculando-a. Ela não autentica a identidade do revisor. A gravação sincroniza o arquivo; uma última linha incompleta bloqueia novos acréscimos. Preserve o arquivo, escolha outra pasta se necessário e recupere as linhas completas separadamente. Não há recuperação automática de rascunhos.
- Todos os registros são de **desenvolvimento**. `elegivel_treino`, `elegivel_prova` e `elegivel_avaliacao` são sempre falsos. Classe D depende de autorização explícita futura do dono. O gerador não contém função de treino, avaliação independente, envio ou integração ao NEXA.
- O modelo recebe regras e a lição do médico. Os testes usam gerador e subprocesso falsos, com dados descartáveis em pastas temporárias, sem alimentar a instrução ou a pasta real.

## Verificação

```sh
/tmp/nbin/node --test tests/nexa-core-licoes.test.mjs
```

Em 28/12/2026, os 10 testes passaram usando apenas o gerador falso e o loopback. O ambiente isolado inicialmente recusou a abertura da porta local; a repetição com permissão para loopback passou. O modelo real e os conjuntos protegidos não foram executados. A tela tem regras responsivas para 390 e 1440 px, sem verificação visual em navegador nesta rodada.

**NEXA Core:** Data real e Audit de consultas reais não se aplicam; a proveniência e o histórico locais dos sintéticos estão cobertos. Preservação coberta por acréscimo e versões; recuperação parcial (linhas completas preservadas, rascunhos voláteis); exportação restrita ao JSONL local, sem integração; evolução coberta pelo esquema versionado e pelos testes de desenvolvimento. O Core e o site permanecem sem integração com este gerador.
