NEXA S7.9 - PACOTE WINDOWS UNICO (homologacao desktop) - SOMENTE DADOS SINTETICOS - sem paciente real
Uma sessao fisica, um computador de unidade modesto. Nada sai deste computador (servidor so em 127.0.0.1).

PREPARO (2 min)
 1. Extraia TODA a pasta do .zip (nao execute de dentro do zip). Se o Windows bloquear: botao direito no .zip > Propriedades > Desbloquear, antes de extrair.
 2. Feche outros programas pesados. Tenha Edge e/ou Chrome instalados. Deixe o computador na tomada.

PROCEDIMENTO (duplo clique em RUN-NEXA-S73.cmd; nao precisa ser administrador; nao altera politica do PC)
 Ordem, minutos e o que VOCE faz:
  0) Perguntas de atestacao (E11-E15), UMA vez, no console: responda s / n / Enter (= nao sei).        ~1 min   voce: responder
  Para CADA navegador (Edge, depois Chrome):
  1) Testes automaticos: 10 consultas seguidas, perda de rede, aptidao do computador, CPU/memoria.      ~2 min   voce: nada (nao feche a janela)
  2) Encerramento abrupto: o executor mata o navegador do perfil temporario e verifica a recuperacao.  ~1 min   voce: nada
  3) BLOQUEIO DE TELA: quando pedir, pressione ENTER; o PC bloqueia; desbloqueie com sua senha.        ~3 min   voce: ENTER + senha  (pule: -SkipLock)
  4) SUSPENDER/RETOMAR (so no 1o navegador): pressione ENTER, depois SUSPENDA o PC voce mesmo
     (Iniciar > Energia > Suspender), espere ~30 s, acorde, desbloqueie. O executor NAO suspende nada.  ~3 min   voce: ENTER + suspender (pule: -SkipSleep)
  5) MICROFONE REAL: na janela, "Gravar 5 s", permita o microfone, diga "teste ficticio, um, dois,
     tres", "Ouvir gravacao", marque "Ouvi a minha frase". Depois ENTER no console.                    ~1 min   voce: falar + ouvir  (pule: -SkipMic)
  6) REINICIO (OPCIONAL, uma vez, no fim): rode com -PrepareReboot. Reinicie o PC voce mesmo; ao entrar,
     abra o Prompt de Comando nesta pasta e digite:  RUN-NEXA-S73.cmd -Resume                          ~4 min   voce: reiniciar + 1 comando
 Total: cerca de 10 min por navegador mais 5 min de extras (sem o reinicio opcional).
 Voce faz so: responder s/n, ENTER, desbloquear, suspender/acordar, falar a frase e ouvir. Todo o resto e automatico.

RESULTADO
 Pasta S73-RESULT\ com 3 arquivos: S79-RESULT-<hash>-<data>.json (ENVIE ESTE), .md e .html (resumo de uma pagina para voce ler: PASS/FAIL/NOT_RUN por item).
 O relatorio e sanitizado: sem nome do computador (somente um hash), sem usuario, sem caminhos de pasta, sem IP. Sem audio. Diz "SINTETICO - sem paciente real".
 Para enviar so o JSON: anexe unicamente S73-RESULT\S79-RESULT-*.json (nao envie o .zip, perfis nem outras pastas). Itens nao executados aparecem como NOT_RUN (isso e valido, nao e erro).

PROBLEMAS COMUNS (nao altere politicas, nao desative antivirus, nao use conta de administrador para contornar)
 - "Arquivo alterado, ausente ou corrompido": o pacote foi modificado ou a extracao falhou. Extraia de novo do .zip original; se persistir, peca outro pacote.
 - Antivirus/SmartScreen avisa ou bloqueia o .cmd/.ps1: nao ha instalador nem rede; o script e texto simples e verificavel. Anote o nome do alerta e envie ao responsavel. Nao crie excecoes por conta propria.
 - "Modo restrito" / Constrained Language Mode (AppLocker/WDAC) ou "execucao de scripts desabilitada": e politica institucional; o executor termina com codigo 3 e uma mensagem. Nao tente contornar. Alternativa: se houver Node.js, rode "node serve-selftest.cjs" e abra o endereco mostrado com ?auto=1 no Edge/Chrome; ou peca ao TI. Anotar o bloqueio e um achado valido.
 - "Nao foi possivel abrir 127.0.0.1:18473": porta em uso ou bloqueada. Repita com -Port 18474.
 - Microfone sem permissao/sem som: verifique Configuracoes > Privacidade > Microfone para o navegador. A permissao e do Windows ou da politica do navegador (relatada como achado).
 - O PC nao reinicia/dorme: a unidade pode bloquear isso; registre e pule (-SkipSleep). O reinicio e sempre opcional.
 - Fechou a janela sem querer: rode de novo o .cmd (perfis temporarios sao recriados e apagados no fim).
 - Parametros: -Browsers edge | -Browsers chrome ; -SkipLock -SkipSleep -SkipMic -SkipAttest ; -PrepareReboot ; -Resume ; -Port N.

O QUE O EXECUTOR NUNCA FAZ: nao grava no registro, nao cria tarefa agendada/servico/RunOnce, nao mexe em antivirus/firewall, nao pede administrador, nao usa a internet,
 nao suspende/reinicia/desliga o computador (so voce faz), nao apaga nada fora dos seus perfis temporarios. Le (somente leitura) politicas de navegador e CPU/memoria dos processos do proprio teste.
