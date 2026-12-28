# Teste de voz local do NEXA

Só consulta inventada. Não use com paciente.

Copie [abrir.command](abrir.command) para Documentos e abra com dois cliques. O atalho procura a tela no próprio diretório e em `~/Documents/NEXA/nexa-offline-wt/tools/core-offline/tela`. Se o repositório estiver em outra pasta, indique a pasta da tela em `NEXA_OFFLINE_DIR`.

Use os modelos já disponíveis no Mac, com a mesma configuração do [ensaio local](../README.md). O atalho aceita `NEXA_PATHS` e procura `paths-offline.txt` junto ao atalho, em `~/Documents/NEXA` e em `tools/core-offline`. Sem esse arquivo, usa os caminhos padrão do ensaio. Use Node já disponível, preferencialmente `/tmp/nbin/node` neste Mac.

1. Confirme que a consulta é inventada. Se fizer os dois papéis, marque a opção correspondente.
2. Grave por até oito minutos e pare. O NEXA usa o Whisper, modelos e regras locais. Confira as frases e a conversa.
3. Avalie os seis campos e salve a avaliação.
4. Para guardar também a conversa inventada, confirme essa escolha e toque no botão separado.
5. Apague para testar outra consulta ou toque em Sair para encerrar.

O áudio e arquivos de trabalho permanecem na pasta temporária privada durante o processamento. Ao terminar, a pasta é removida. A gravação para ouvir novamente fica na memória da página até Apagar, Sair, erro ou fechamento da aba. O servidor termina após 20 minutos sem ação ou progresso de etapa. Cada instância processa uma gravação por vez.

Os arquivos de avaliação são particulares (0600), em `~/Documents/NEXA/licoes/teste-voz-AAAA-MM-DD-HHMM.json`. Se houver outro arquivo no mesmo minuto, um sufixo numérico preserva a avaliação anterior. A guarda opcional da consulta vai em `licoes/ficticias/`. As classificações são uma avaliação de desenvolvimento, com elegibilidade para avaliação formal e treino desativada. Nenhuma informação segue para o site ou para serviços externos.

A tela usa o esquema estrito de contagens em `core/schemas/radar-record.mjs` e as provas de frases do ensaio por fatos. O texto das provas e os arquivos intermediários desaparecem com o teste. A consulta opcional guarda transcrição, prontuário, notas e avisos, com versão e opções na avaliação anexada. Não há recuperação da gravação após sair.
