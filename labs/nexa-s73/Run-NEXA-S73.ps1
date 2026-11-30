#requires -Version 5.1
<#
 NEXA S7.3 - executor unico de homologacao desktop (Windows, Edge + Chrome). SOMENTE DADOS SINTETICOS.
 - Sobe um servidor SOMENTE em 127.0.0.1 (sem rede, sem admin), serve 2 arquivos verificados por SHA-256 e recebe 1 relatorio local.
 - Abre Edge e Chrome com perfil TEMPORARIO isolado (nao toca no seu perfil, senhas, cookies ou historico).
 - Executa sozinho: testes automaticos, ENCERRAMENTO ABRUPTO REAL (o proprio executor mata o navegador deste perfil temporario e reabre para verificar a recuperacao)
   e BLOQUEIO DE TELA (pede ENTER, bloqueia a estacao com LockWorkStation; voce so desbloqueia). O unico passo humano obrigatorio e o microfone real (permitir, falar a frase ficticia, confirmar que ouviu).
 - Registra versao do navegador/Windows, politicas institucionais de navegador (somente leitura) e grava um JSON em .\S73-RESULT\.
 Nao envia nada para a internet. Nao altera politicas, registro ou configuracoes. Nao usa paciente real.
#>
param([string[]]$Browsers=@('edge','chrome'),[int]$Port=18473,[string]$OutDir=(Join-Path $PSScriptRoot 'S73-RESULT'),[int]$AutoTimeoutS=300,[switch]$SkipLock,[switch]$SkipMic,[switch]$KeepProfiles)
$ErrorActionPreference='Stop'
# ---- 0. preflight (read-only): fail early with a readable message instead of an obscure error later
if($env:OS -ne 'Windows_NT'){ Write-Host 'Este executor e somente para Windows.' -ForegroundColor Red; exit 2 }
if($ExecutionContext.SessionState.LanguageMode -ne 'FullLanguage'){ Write-Host ('PowerShell em modo restrito ('+$ExecutionContext.SessionState.LanguageMode+'): politica institucional impede este executor. Nao tente contornar. Alternativa sem PowerShell: abrir labs\nexa-s73\README_PT.txt (opcao Node) ou pedir ao TI.') -ForegroundColor Red; exit 3 }
Write-Host 'NEXA S7.3 - homologacao desktop SINTETICA. Nenhum paciente real. Nada sai deste computador.' -ForegroundColor Yellow
# ---- 1. integrity of the served files
$manifest=Get-Content (Join-Path $PSScriptRoot 'S73-MANIFEST.json') -Raw | ConvertFrom-Json
$served=@{'/'='windows-selftest.html';'/nexa-audio-checkpoint-p0.js'='nexa-audio-checkpoint-p0.js'}
$mime=@{'/'='text/html; charset=utf-8';'/nexa-audio-checkpoint-p0.js'='text/javascript; charset=utf-8'}
foreach($f in $manifest.files.PSObject.Properties){
  $h=(Get-FileHash -Algorithm SHA256 -LiteralPath (Join-Path $PSScriptRoot $f.Name)).Hash.ToLower()
  if($h -ne $f.Value){ throw "Arquivo alterado ou corrompido: $($f.Name) (esperado $($f.Value), obtido $h). Nao executar." }
}
Write-Host 'Arquivos verificados (SHA-256).' -ForegroundColor Green
try{ New-Item -ItemType Directory -Force -Path $OutDir | Out-Null; $probe=Join-Path $OutDir '.w'; Set-Content -LiteralPath $probe -Value 'x'; Remove-Item -LiteralPath $probe -Force }
catch{ $OutDir=Join-Path $env:TEMP 'S73-RESULT'; New-Item -ItemType Directory -Force -Path $OutDir | Out-Null; Write-Host "Pasta do executor sem permissao de escrita; resultado em: $OutDir" -ForegroundColor Yellow }
# ---- 2. loopback listener
$csp="default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; media-src blob:; connect-src 'self' http://127.0.0.1:9; base-uri 'none'; form-action 'none'"
$listener=New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://127.0.0.1:$Port/")
try{ $listener.Start() } catch { throw "Nao foi possivel abrir 127.0.0.1:$Port (porta em uso ou politica local). Tente -Port 18474, ou use Node: node serve-selftest.cjs. Detalhe: $($_.Exception.Message)" }
$script:pending=$null; $script:phase=''; $script:raw=$null; $script:acked=0; $script:expected=$null
function Handle($ctx){
  $req=$ctx.Request; $res=$ctx.Response
  try{
    $res.Headers.Add('Content-Security-Policy',$csp); $res.Headers.Add('Cache-Control','no-store'); $res.Headers.Add('X-Content-Type-Options','nosniff'); $res.Headers.Add('Permissions-Policy','microphone=(self)')
    $p=$req.Url.AbsolutePath
    if($req.HttpMethod -eq 'GET' -and $p -eq '/__expected'){
      if($script:expected){ $bytes=[Text.Encoding]::UTF8.GetBytes(($script:expected | ConvertTo-Json -Compress -Depth 4)); $res.StatusCode=200; $res.ContentType='application/json'; $res.OutputStream.Write($bytes,0,$bytes.Length) } else { $res.StatusCode=404 }
    } elseif($req.HttpMethod -eq 'GET' -and $served.ContainsKey($p)){
      $bytes=[IO.File]::ReadAllBytes((Join-Path $PSScriptRoot $served[$p])); $res.StatusCode=200; $res.ContentType=$mime[$p]; $res.OutputStream.Write($bytes,0,$bytes.Length)
    } elseif($req.HttpMethod -eq 'POST' -and $p -eq '/__report'){
      if($req.ContentLength64 -gt 524288){ $res.StatusCode=413 } else {
        $sr=New-Object IO.StreamReader($req.InputStream,[Text.Encoding]::UTF8); $body=$sr.ReadToEnd()
        $j=$body | ConvertFrom-Json
        if($j.results.synthetic -ne $true){ $res.StatusCode=400 } else { $script:raw=$body; $script:phase=[string]$j.phase; if($j.progress){ $script:acked=[int]$j.progress.acked; if($j.progress.e){ $script:expected=$j.progress } }; $res.StatusCode=204 }
      }
    } else { $res.StatusCode=404 }
  } catch { try{ $res.StatusCode=500 }catch{} }
  finally { try{ $res.Close() }catch{} }
}
function Pump([scriptblock]$done,[int]$timeoutS){
  $deadline=(Get-Date).AddSeconds($timeoutS)
  while((Get-Date) -lt $deadline){
    if(& $done){ return $true }
    if($null -eq $script:pending){ $script:pending=$listener.GetContextAsync() }
    if($script:pending.Wait(300)){ $ctx=$script:pending.Result; $script:pending=$null; Handle $ctx }
  }
  return $false
}
# ---- 3. environment facts (read-only)
$os=Get-CimInstance Win32_OperatingSystem; $cs=Get-CimInstance Win32_ComputerSystem
$sysDrive=Get-PSDrive -Name ($env:SystemDrive.TrimEnd(':'))
$hostHash=([BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash([Text.Encoding]::UTF8.GetBytes($env:COMPUTERNAME))).Replace('-','').Substring(0,12)).ToLower()
$env_=[ordered]@{ windows=$os.Caption; version=$os.Version; build=$os.BuildNumber; arch=$os.OSArchitecture; ramGB=[math]::Round($cs.TotalPhysicalMemory/1GB,1); systemDriveFreeGB=[math]::Round($sysDrive.Free/1GB,1); powershell=$PSVersionTable.PSVersion.ToString(); hostHash=$hostHash; sessionName=$env:SESSIONNAME; domainJoined=[bool]$cs.PartOfDomain }
function Get-Policies($vendorPath){
  $o=@{}; foreach($root in 'HKLM:','HKCU:'){ $k="$root\SOFTWARE\Policies\$vendorPath"; if(Test-Path $k){ $item=Get-ItemProperty $k; foreach($pr in $item.PSObject.Properties){ if($pr.Name -notlike 'PS*'){ $o["$root$($pr.Name)"]=[string]$pr.Value } } } }
  return $o
}
$exe=@{
  edge=@("${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe","$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe")
  chrome=@("$env:ProgramFiles\Google\Chrome\Application\chrome.exe","${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe","$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe")
}
$policyPath=@{edge='Microsoft\Edge';chrome='Google\Chrome'}
$all=[ordered]@{ suite='nexa-s73-windows-executor'; version=1; synthetic=$true; startedAt=(Get-Date).ToString('o'); environment=$env_; browsers=[ordered]@{} }
function ProfileProcs($prof){ @(Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -and $_.CommandLine.Contains($prof) }) }
function ProfileAlive($prof){ (ProfileProcs $prof).Count -gt 0 }
function KillProfile($prof){ foreach($pr in (ProfileProcs $prof)){ Stop-Process -Id $pr.ProcessId -Force -ErrorAction SilentlyContinue } }   # ONLY processes whose command line carries the temporary profile of this run
function Launch($path,$prof,$query){
  $args_=@(('--user-data-dir="'+$prof+'"'),'--no-first-run','--no-default-browser-check','--disable-extensions','--disable-sync','--autoplay-policy=no-user-gesture-required','--new-window',"http://127.0.0.1:$Port/$query")
  Start-Process -FilePath $path -ArgumentList $args_ | Out-Null
}
function Snap($label,$entry){ if($script:raw){ $entry.reports[$label]=($script:raw | ConvertFrom-Json).results } }
try{
foreach($b in $Browsers){
  $path=$exe[$b] | Where-Object { Test-Path $_ } | Select-Object -First 1
  $entry=[ordered]@{ installed=[bool]$path }
  if(-not $path){ $entry.status='NOT_RUN'; $entry.reason='navegador nao instalado'; $all.browsers[$b]=$entry; Write-Host "[$b] nao instalado - NOT_RUN" -ForegroundColor Red; continue }
  $entry.version=(Get-Item $path).VersionInfo.ProductVersion; $entry.policies=Get-Policies $policyPath[$b]
  $prof=Join-Path $env:TEMP "nexa-s73-profile-$b"; if(Test-Path $prof){ Remove-Item -Recurse -Force $prof }
  $entry.reports=[ordered]@{}
  Write-Host "[$b $($entry.version)] 1/4 testes automaticos (~1 min). Nao feche a janela." -ForegroundColor Cyan
  $script:phase=''; $script:raw=$null; Launch $path $prof '?auto=1'
  $entry.autoCompleted=(Pump { $script:phase -eq 'auto-complete' } $AutoTimeoutS); Snap 'auto' $entry
  KillProfile $prof; $null=Pump { -not (ProfileAlive $prof) } 20
  # 2/4 REAL abrupt termination, driven by this script
  Write-Host "[$b] 2/4 encerramento abrupto: gravando e, apos 4 trechos confirmados, o executor encerra o navegador a forca." -ForegroundColor Cyan
  $script:phase=''; $script:acked=0; $script:raw=$null; Launch $path $prof '?phase=kill'
  $okk=Pump { $script:acked -ge 4 } 90
  if($okk){ $entry.killedAtAcked=$script:acked; KillProfile $prof; $null=Pump { -not (ProfileAlive $prof) } 30; Start-Sleep -Seconds 2
    $script:phase=''; $script:raw=$null; Launch $path $prof '?resume=1'; $null=Pump { $script:phase -eq 'm04' } 90; Snap 'kill-resume' $entry; KillProfile $prof; $null=Pump { -not (ProfileAlive $prof) } 20 }
  else { $entry.killTest='NOT_RUN (a gravacao sintetica nao chegou a 4 trechos)'; KillProfile $prof }
  # 3/4 lock screen (needs the person to unlock)
  if(-not $SkipLock){
    $script:phase=''; $script:raw=$null; Launch $path $prof '?phase=lock'
    if(Pump { $script:phase -eq 'lock-ready' } 60){
      Read-Host "[$b] 3/4 bloqueio de tela: a gravacao de 120 s comecou. Pressione ENTER para BLOQUEAR este computador agora; depois desbloqueie com a sua senha"
      $lockAt=[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds(); Start-Process -FilePath 'rundll32.exe' -ArgumentList 'user32.dll,LockWorkStation'
      $done=Pump { $script:phase -eq 'm02' } 240; Snap 'lock' $entry
      $m=$entry.reports['lock'].tests.M02
      if($done -and $m.stamps){ $after=@($m.stamps | Where-Object { $_ -ge $lockAt }); $gap=0; for($i=1;$i -lt $after.Count;$i++){ $gap=[math]::Max($gap,$after[$i]-$after[$i-1]) }
        $entry.lockEvaluation=[ordered]@{ lockRequestedAtEpochMs=$lockAt; chunksAfterLock=$after.Count; maxGapAfterLockMs=$gap; verdict=$(if($after.Count -lt 3){'INCONCLUSIVO (poucos trechos apos o bloqueio)'}elseif($gap -gt 3000){'INTERROMPIDA/ESTRANGULADA durante o bloqueio'}else{'CONTINUOU sem lacuna relevante (tom sintetico; nao prova captacao real do microfone nem audibilidade)'}) } }
      else { $entry.lockEvaluation='NOT_RUN (relatorio do bloqueio nao recebido)' } }
    else { $entry.lockEvaluation='NOT_RUN (gravacao nao iniciou)' }
    KillProfile $prof; $null=Pump { -not (ProfileAlive $prof) } 20
  } else { $entry.lockEvaluation='NOT_RUN (-SkipLock)' }
  # 4/4 real microphone (the only mandatory human step)
  if(-not $SkipMic){
    $script:phase=''; $script:raw=$null; Launch $path $prof ''
    Write-Host "[$b] 4/4 MICROFONE REAL: na janela, clique 'Gravar 5 s', PERMITA o microfone, diga 'teste ficticio, um, dois, tres', clique 'Ouvir gravacao' e marque 'Ouvi a minha frase' se ouviu." -ForegroundColor Yellow
    $null=Read-Host "Pressione ENTER aqui quando terminar (ou para pular)"; $null=Pump { $false } 3; Snap 'mic' $entry
    KillProfile $prof; $null=Pump { -not (ProfileAlive $prof) } 20
  } else { $entry.mic='NOT_RUN (-SkipMic)' }
  $all.browsers[$b]=$entry
  if(-not $KeepProfiles -and (Test-Path $prof)){ Start-Sleep -Seconds 2; Remove-Item -Recurse -Force $prof -ErrorAction SilentlyContinue }
}
} finally { $listener.Stop(); $listener.Close() }
$all.finishedAt=(Get-Date).ToString('o')
$file=Join-Path $OutDir ("S73-RESULT-$hostHash-"+(Get-Date -Format 'yyyyMMdd-HHmmss')+'.json')
($all | ConvertTo-Json -Depth 12) | Set-Content -Encoding UTF8 -LiteralPath $file
Write-Host "Resultado salvo em: $file" -ForegroundColor Green
Write-Host 'Envie somente esse arquivo JSON (sem audio, sem dados reais). Perfis temporarios foram removidos.'
foreach($b in $all.browsers.Keys){ $r=$all.browsers[$b].reports; if($r){ foreach($ph in $r.Keys){ $t=$r[$ph].tests; if($t){ $c=@{}; foreach($k in $t.PSObject.Properties){ $c[$k.Value.status]++ }; Write-Host ("[$b/$ph] "+(($c.GetEnumerator()|ForEach-Object{"$($_.Key)=$($_.Value)"}) -join ' ')) } }; if($all.browsers[$b].lockEvaluation){ Write-Host "[$b/lock] $($all.browsers[$b].lockEvaluation.verdict)" } } }
