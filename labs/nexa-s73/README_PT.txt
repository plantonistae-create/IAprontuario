NEXA S7.3/S7.4 - Homologacao desktop (Windows) - SOMENTE DADOS SINTETICOS
1) Extraia TODA a pasta (nao execute de dentro do zip). Se o Windows bloquear: botao direito no .zip > Propriedades > Desbloquear, antes de extrair.
2) Duplo clique em RUN-NEXA-S73.cmd (nao precisa ser administrador; nao altera a politica de execucao do PC).
3) O executor faz sozinho, para Edge e depois Chrome (perfil TEMPORARIO, apagado no fim):
   - testes automaticos (~1 min); encerramento abrupto REAL (ele mesmo encerra o navegador e verifica a recuperacao).
4) Voce faz so duas coisas por navegador:
   a) BLOQUEIO DE TELA: quando pedir, pressione ENTER, o PC bloqueia; desbloqueie com sua senha (pule com -SkipLock).
   b) MICROFONE REAL: na janela, clique "Gravar 5 s", permita o microfone, diga "teste ficticio, um, dois, tres", clique "Ouvir gravacao" e marque "Ouvi a minha frase" (pule com -SkipMic).
5) Envie SOMENTE S73-RESULT\S73-RESULT-*.json (sem audio, sem dado real).
Nada sai deste computador (servidor so em 127.0.0.1). Se a unidade bloquear o PowerShell ou a porta, anote: e um achado valido.
Alternativa com Node.js instalado: node serve-selftest.cjs e abra o endereco mostrado com ?auto=1.
