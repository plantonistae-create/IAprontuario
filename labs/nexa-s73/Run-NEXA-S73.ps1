#requires -Version 5.1
<#
 NEXA S7.9 - pacote Windows unico de homologacao desktop (Edge + Chrome). SOMENTE DADOS SINTETICOS. Sessao fisica unica.
 - Sobe um servidor SOMENTE em 127.0.0.1 (sem rede, sem admin), serve 3 arquivos verificados por SHA-256 e recebe relatorios locais.
 - Verifica TODOS os arquivos do pacote contra S73-MANIFEST.json antes de executar qualquer coisa.
 - Abre Edge e Chrome com perfil TEMPORARIO isolado (nao toca no seu perfil, senhas, cookies ou historico).
 - Fases automaticas por navegador: testes (10 consultas seguidas, perda de rede, aptidao E01-E15), encerramento abrupto REAL, amostragem de CPU/memoria (a cada 5 s, somente leitura).
 - Fases com pessoa: bloqueio de tela (ENTER), suspender/retomar (a pessoa suspende; o executor NUNCA suspende, reinicia ou desliga), microfone real, reinicio opcional (-PrepareReboot ... -Resume).
 - Relatorio final sanitizado: 1 JSON + 1 resumo (MD e HTML), sem nome do computador (somente hash), sem usuario, sem caminhos, sem IPs.
 Nao envia nada para a internet. Nao altera politicas, registro, antivirus ou configuracoes. Nao usa paciente real.
#>
param([string[]]$Browsers=@('edge','chrome'),[int]$Port=18473,[string]$OutDir=(Join-Path $PSScriptRoot 'S73-RESULT'),[int]$AutoTimeoutS=300,[switch]$SkipLock,[switch]$SkipMic,[switch]$SkipSleep,[switch]$SkipAttest,[switch]$PrepareReboot,[switch]$Resume,[switch]$KeepProfiles)
$ErrorActionPreference='Stop'
# ---- 0. preflight (read-only): fail early with a readable message instead of an obscure error later
if($env:OS -ne 'Windows_NT'){ Write-Host 'Este executor e somente para Windows.' -ForegroundColor Red; exit 2 }
if($ExecutionContext.SessionState.LanguageMode -ne 'FullLanguage'){ Write-Host ('PowerShell em modo restrito ('+$ExecutionContext.SessionState.LanguageMode+'): politica institucional impede este executor. Nao tente contornar. Alternativa sem PowerShell: abrir README_PT.txt (opcao Node) ou pedir ao TI.') -ForegroundColor Red; exit 3 }
Write-Host 'NEXA S7.9 - homologacao desktop SINTETICA. Nenhum paciente real. Nada sai deste computador.' -ForegroundColor Yellow
# ---- 1. integrity of EVERY shipped file (S73-MANIFEST.json lists all of them)
$manifestPath=Join-Path $PSScriptRoot 'S73-MANIFEST.json'
$manifest=Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json
$bad=@()
foreach($f in $manifest.files.PSObject.Properties){
  $fp=Join-Path $PSScriptRoot $f.Name
  if(-not (Test-Path -LiteralPath $fp)){ $bad+=($f.Name+' (ausente)'); continue }
  $h=(Get-FileHash -Algorithm SHA256 -LiteralPath $fp).Hash.ToLower()
  if($h -ne $f.Value){ $bad+=$f.Name }
}
if($bad.Count -gt 0){ throw ('Arquivo(s) alterado(s), ausente(s) ou corrompido(s): '+($bad -join ', ')+'. Nao executar; peca um novo pacote.') }
$known=@($manifest.files.PSObject.Properties | ForEach-Object { $_.Name }) + @('S73-MANIFEST.json')
$extra=@(Get-ChildItem -LiteralPath $PSScriptRoot -File | Where-Object { $known -notcontains $_.Name } | ForEach-Object { $_.Name })
if($extra.Count -gt 0){ Write-Host ('Aviso: arquivos fora do pacote nesta pasta (ignorados): '+($extra -join ', ')) -ForegroundColor Yellow }
$packageHash=(Get-FileHash -Algorithm SHA256 -LiteralPath $manifestPath).Hash.ToLower()
Write-Host ('Todos os arquivos do pacote verificados (SHA-256). Pacote '+$packageHash.Substring(0,16)) -ForegroundColor Green
$served=@{'/'='windows-selftest.html';'/nexa-audio-checkpoint-p0.js'='nexa-audio-checkpoint-p0.js';'/report-tools.js'='report-tools.js'}
$mime=@{'/'='text/html; charset=utf-8';'/nexa-audio-checkpoint-p0.js'='text/javascript; charset=utf-8';'/report-tools.js'='text/javascript; charset=utf-8'}
try{ New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
  $probe=Join-Path $OutDir ('.nexa-s73-' + [Guid]::NewGuid().ToString('N') + '.tmp')
  $stream=[IO.File]::Open($probe,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
  $stream.Dispose()
  Remove-Item -LiteralPath $probe -Force
}
catch{ $OutDir=Join-Path $env:TEMP 'S73-RESULT'; New-Item -ItemType Directory -Force -Path $OutDir | Out-Null; Write-Host 'Pasta do executor sem permissao de escrita; resultado sera gravado na pasta temporaria do usuario.' -ForegroundColor Yellow }
# ---- 2. loopback listener
$csp="default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; media-src blob:; connect-src 'self' http://127.0.0.1:9; base-uri 'none'; form-action 'none'"
$listener=New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://127.0.0.1:$Port/")
try{ $listener.Start() } catch { throw "Nao foi possivel abrir 127.0.0.1:$Port (porta em uso ou politica local). Tente -Port 18474, ou use Node: node serve-selftest.cjs. Detalhe: $($_.Exception.Message)" }
$script:pending=$null; $script:phase=''; $script:raw=$null; $script:acked=0; $script:expected=$null
$script:attestJson='{}'; $script:queue=@{}; $script:finalInput=$null; $script:finalOut=$null
function WriteJson($res,[string]$text){ $bytes=[Text.Encoding]::UTF8.GetBytes($text); $res.StatusCode=200; $res.ContentType='application/json'; $res.OutputStream.Write($bytes,0,$bytes.Length) }
function ReadBody($req,[int]$max){ if($req.ContentLength64 -gt $max){ return $null }; $sr=New-Object IO.StreamReader($req.InputStream,[Text.Encoding]::UTF8); return $sr.ReadToEnd() }
function Handle($ctx){
  $req=$ctx.Request; $res=$ctx.Response
  try{
    $res.Headers.Add('Content-Security-Policy',$csp); $res.Headers.Add('Cache-Control','no-store'); $res.Headers.Add('X-Content-Type-Options','nosniff'); $res.Headers.Add('Permissions-Policy','microphone=(self)')
    $p=$req.Url.AbsolutePath
    if($req.HttpMethod -eq 'GET' -and $p -eq '/__expected'){
      if($script:expected){ WriteJson $res ($script:expected | ConvertTo-Json -Compress -Depth 4) } else { $res.StatusCode=404 }
    } elseif($req.HttpMethod -eq 'GET' -and $p -eq '/__attest'){
      WriteJson $res $script:attestJson
    } elseif($req.HttpMethod -eq 'GET' -and $p -eq '/__queue'){
      $id=[string]$req.QueryString['id']; $n=0; if($id -and $script:queue.ContainsKey($id)){ $n=$script:queue[$id].Count }
      WriteJson $res ('{"n":'+$n+'}')
    } elseif($req.HttpMethod -eq 'GET' -and $p -eq '/__final-input'){
      if($script:finalInput){ WriteJson $res $script:finalInput } else { $res.StatusCode=404 }
    } elseif($req.HttpMethod -eq 'GET' -and $served.ContainsKey($p)){
      $bytes=[IO.File]::ReadAllBytes((Join-Path $PSScriptRoot $served[$p])); $res.StatusCode=200; $res.ContentType=$mime[$p]; $res.OutputStream.Write($bytes,0,$bytes.Length)
    } elseif($req.HttpMethod -eq 'POST' -and $p -eq '/__queue'){
      $body=ReadBody $req 65536
      if($null -eq $body){ $res.StatusCode=413 } else {
        $j=$body | ConvertFrom-Json; $id=[string]$j.id; $k=[string]$j.item.k
        if(-not $id -or -not $k){ $res.StatusCode=400 } else {
          if(-not $script:queue.ContainsKey($id)){ $script:queue[$id]=@{} }
          $dup=$script:queue[$id].ContainsKey($k); $script:queue[$id][$k]=1
          WriteJson $res ('{"n":'+$script:queue[$id].Count+',"dup":'+$(if($dup){'true'}else{'false'})+'}')
        }
      }
    } elseif($req.HttpMethod -eq 'POST' -and $p -eq '/__final-output'){
      $body=ReadBody $req 4194304
      if($null -eq $body){ $res.StatusCode=413 } else { $script:finalOut=$body; $res.StatusCode=204 }
    } elseif($req.HttpMethod -eq 'POST' -and $p -eq '/__report'){
      $body=ReadBody $req 524288
      if($null -eq $body){ $res.StatusCode=413 } else {
        $j=$body | ConvertFrom-Json
        if($j.results.synthetic -ne $true){ $res.StatusCode=400 } else { $script:raw=$body; $script:phase=[string]$j.phase; if($j.progress){ $script:acked=[int]$j.progress.acked; if($j.progress.e){ $script:expected=$j.progress } }; $res.StatusCode=204 }
      }
    } else { $res.StatusCode=404 }
  } catch { try{ $res.StatusCode=500 }catch{} }
  finally { try{ $res.Close() }catch{} }
}
# ---- 2b. read-only resource sampling of THIS run's browser processes (Win32_Process: CPU time + working set), every 5 s while the executor waits on the page
$script:sampleProf=$null; $script:samples=New-Object System.Collections.ArrayList; $script:lastSample=Get-Date; $script:prevCpu=@{}; $script:prevAt=$null; $script:cores=1
function ProfileProcs($prof){ @(Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -and $_.CommandLine.Contains($prof) }) }
function ProfileAlive($prof){ (ProfileProcs $prof).Count -gt 0 }
function KillProfile($prof){ foreach($pr in (ProfileProcs $prof)){ Stop-Process -Id $pr.ProcessId -Force -ErrorAction SilentlyContinue } }   # ONLY processes whose command line carries the temporary profile of this run
function SampleNow(){
  if(-not $script:sampleProf){ return }
  $now=Get-Date
  if(($now-$script:lastSample).TotalSeconds -lt 5){ return }
  $script:lastSample=$now
  $procs=@(ProfileProcs $script:sampleProf)
  if($procs.Count -eq 0){ return }
  $ws=0.0; $dcpu=0.0; $cur=@{}
  foreach($pr in $procs){
    $key=[string]$pr.ProcessId; $t=[double]$pr.KernelModeTime+[double]$pr.UserModeTime; $ws+=[double]$pr.WorkingSetSize; $cur[$key]=$t
    if($script:prevCpu.ContainsKey($key)){ $dcpu+=($t-$script:prevCpu[$key]) }
  }
  $pct=$null
  if($script:prevAt){ $dt=($now-$script:prevAt).TotalSeconds; if($dt -gt 0){ $pct=[math]::Round((($dcpu/10000000.0)/$dt)*100/$script:cores,1) } }
  $script:prevCpu=$cur; $script:prevAt=$now
  [void]$script:samples.Add(@{ cpu=$pct; wsMB=[math]::Round($ws/1MB,1); n=$procs.Count })
}
function SummarizeSamples(){
  $s=@($script:samples)
  $o=[ordered]@{ intervalS=5; samples=$s.Count; cpuAvgPct=$null; cpuMaxPct=$null; workingSetAvgMB=$null; workingSetMaxMB=$null; processCountMax=0 }
  if($s.Count -gt 0){
    $ws=@($s | ForEach-Object { $_.wsMB }); $o.workingSetAvgMB=[math]::Round(($ws | Measure-Object -Average).Average,1); $o.workingSetMaxMB=($ws | Measure-Object -Maximum).Maximum
    $o.processCountMax=(@($s | ForEach-Object { $_.n }) | Measure-Object -Maximum).Maximum
    $cpus=@($s | Where-Object { $null -ne $_.cpu } | ForEach-Object { $_.cpu })
    if($cpus.Count -gt 0){ $m=$cpus | Measure-Object -Average -Maximum; $o.cpuAvgPct=[math]::Round($m.Average,1); $o.cpuMaxPct=$m.Maximum }
  }
  return $o
}
function Pump([scriptblock]$done,[int]$timeoutS){
  $deadline=(Get-Date).AddSeconds($timeoutS)
  while((Get-Date) -lt $deadline){
    if(& $done){ return $true }
    SampleNow
    if($null -eq $script:pending){ $script:pending=$listener.GetContextAsync() }
    if($script:pending.Wait(300)){ $ctx=$script:pending.Result; $script:pending=$null; Handle $ctx }
  }
  return $false
}
# ---- 3. environment facts (read-only). No computer name, no user name, no paths: only a short hash of the computer name.
$os=Get-CimInstance Win32_OperatingSystem; $cs=Get-CimInstance Win32_ComputerSystem
$sysDrive=Get-PSDrive -Name ($env:SystemDrive.TrimEnd(':'))
$script:cores=[math]::Max(1,[int]$cs.NumberOfLogicalProcessors)
$hostHash=([BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash([Text.Encoding]::UTF8.GetBytes($env:COMPUTERNAME))).Replace('-','').Substring(0,12)).ToLower()
$env_=[ordered]@{ windows=$os.Caption; version=$os.Version; build=$os.BuildNumber; arch=$os.OSArchitecture; ramGB=[math]::Round($cs.TotalPhysicalMemory/1GB,1); logicalCpus=$script:cores; systemDriveFreeGB=[math]::Round($sysDrive.Free/1GB,1); powershell=$PSVersionTable.PSVersion.ToString(); hostHash=$hostHash; domainJoined=[bool]$cs.PartOfDomain }
function Get-Policies($vendorPath){
  $o=@{}; foreach($root in 'HKLM:','HKCU:'){ $k="$root\SOFTWARE\Policies\$vendorPath"; if(Test-Path $k){ $item=Get-ItemProperty $k; foreach($pr in $item.PSObject.Properties){ if($pr.Name -notlike 'PS*'){ $o["$root$($pr.Name)"]=[string]$pr.Value } } } }
  return $o
}
$exe=@{
  edge=@("${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe","$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe")
  chrome=@("$env:ProgramFiles\Google\Chrome\Application\chrome.exe","${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe","$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe")
}
$policyPath=@{edge='Microsoft\Edge';chrome='Google\Chrome'}
function Launch($path,$prof,$query){
  $args_=@(('--user-data-dir="'+$prof+'"'),'--no-first-run','--no-default-browser-check','--disable-extensions','--disable-sync','--autoplay-policy=no-user-gesture-required','--new-window',"http://127.0.0.1:$Port/$query")
  Start-Process -FilePath $path -ArgumentList $args_ | Out-Null
}
function Snap($label,$entry){ if($script:raw){ $entry.reports[$label]=($script:raw | ConvertFrom-Json).results } }
function FirstExe($b){ $exe[$b] | Where-Object { Test-Path $_ } | Select-Object -First 1 }
# ---- 4. final sanitized report: the page (report-tools.js) removes names/paths/IPs, adds items + counts and renders the one-page summary; the same check runs on the outputs.
function Scrub-Text([string]$t,$names){
  foreach($n in $names){ $t=[regex]::Replace($t,[regex]::Escape($n),'<removido>','IgnoreCase') }
  $t=[regex]::Replace($t,'[A-Za-z]:\\\\[^"\s]*','<caminho>')
  $t=[regex]::Replace($t,'\b(?!127\.0\.0\.1\b)(?:\d{1,3}\.){3}\d{1,3}\b','<ip>')
  return $t
}
function WriteUtf8($file,[string]$text){ [IO.File]::WriteAllText($file,$text,(New-Object Text.UTF8Encoding($false))) }
function Finish($all,$baseName,$anyPath){
  $names=@($env:COMPUTERNAME,$env:USERNAME,$env:USERDOMAIN,$env:USERPROFILE,$env:TEMP,$env:LOCALAPPDATA,$env:APPDATA,$PSScriptRoot,$OutDir) | Where-Object { $_ -and $_.Length -ge 3 }
  $json=($all | ConvertTo-Json -Depth 12 -Compress)
  $script:finalInput='{"names":'+(ConvertTo-Json -InputObject @($names) -Compress)+',"report":'+$json+'}'
  $script:finalOut=$null
  $sprof=Join-Path $env:TEMP 'nexa-s73-profile-summary'; if(Test-Path $sprof){ Remove-Item -Recurse -Force $sprof -ErrorAction SilentlyContinue }
  Launch $anyPath $sprof '?phase=summary'
  $null=Pump { $null -ne $script:finalOut } 60
  KillProfile $sprof; $null=Pump { -not (ProfileAlive $sprof) } 20
  if(-not $KeepProfiles -and (Test-Path $sprof)){ Start-Sleep -Seconds 1; Remove-Item -Recurse -Force $sprof -ErrorAction SilentlyContinue }
  $script:finalInput=$null
  $fileJson=Join-Path $OutDir ($baseName+'.json')
  if($script:finalOut){
    $res=$script:finalOut | ConvertFrom-Json
    if(@($res.leaks).Count -gt 0){ Write-Host 'ERRO: o relatorio ainda continha dados identificaveis; NADA foi gravado. Avise o responsavel.' -ForegroundColor Red; exit 4 }
    WriteUtf8 $fileJson $res.json; WriteUtf8 (Join-Path $OutDir ($baseName+'.md')) $res.md; WriteUtf8 (Join-Path $OutDir ($baseName+'.html')) $res.html
    Write-Host ('Resultado geral: '+$res.overall+'  PASS='+$res.counts.PASS+' FAIL='+$res.counts.FAIL+' NOT_RUN='+$res.counts.NOT_RUN) -ForegroundColor Green
  } else {
    Write-Host 'Aviso: o resumo de uma pagina nao foi gerado; gravando somente o JSON com remocao basica de dados identificaveis.' -ForegroundColor Yellow
    WriteUtf8 $fileJson (Scrub-Text $json $names)
  }
  Write-Host "Resultado salvo em: $fileJson" -ForegroundColor Green
  return $fileJson
}
# ---- 5a. -Resume: continue after the (manual) restart of the computer
if($Resume){
  try{
    $stateFile=Join-Path $env:TEMP 'nexa-s73-state.json'
    if(-not (Test-Path -LiteralPath $stateFile)){ Write-Host 'Nenhum estado de reinicio encontrado (rode antes com -PrepareReboot). Nada a retomar.' -ForegroundColor Red; exit 5 }
    $st=Get-Content -LiteralPath $stateFile -Raw | ConvertFrom-Json
    $b=[string]$st.browser; $path=FirstExe $b
    if(-not $path){ Write-Host "Navegador $b nao encontrado; nada a retomar." -ForegroundColor Red; exit 5 }
    $script:expected=$st.expected; $script:phase=''; $script:raw=$null
    Write-Host "[$b] retomada apos reinicio: verificando se os trechos confirmados antes do reinicio sobreviveram." -ForegroundColor Cyan
    Launch $path ([string]$st.profile) '?resume=restart'
    $got=Pump { $script:phase -eq 'r01' } 90
    $rt=$null; if($script:raw){ $rt=($script:raw | ConvertFrom-Json).results.tests.R01 }
    KillProfile ([string]$st.profile); $null=Pump { -not (ProfileAlive ([string]$st.profile)) } 20
    Start-Sleep -Seconds 2
    if(-not $KeepProfiles){ Remove-Item -Recurse -Force ([string]$st.profile) -ErrorAction SilentlyContinue }
    $restart=[pscustomobject]@{ status=$(if($got -and $rt){ [string]$rt.status }else{ 'NOT_RUN' }); detail=$(if($got -and $rt){ [string]$rt.detail }else{ 'retomada nao recebeu resposta da pagina' }) }
    $stateReport=[string]$st.reportFile
    if($stateReport -and (Test-Path -LiteralPath $stateReport)){ $all=Get-Content -LiteralPath $stateReport -Raw | ConvertFrom-Json }
    else { $all=[pscustomobject]@{ suite='nexa-s79-windows-package'; version=2; synthetic=$true; statement='SINTETICO - sem paciente real'; packageHash=$packageHash; environment=$env_; browsers=[pscustomobject]@{} } }
    Add-Member -InputObject $all -NotePropertyName restart -NotePropertyValue $restart -Force
    Add-Member -InputObject $all -NotePropertyName resumedAt -NotePropertyValue ((Get-Date).ToString('o')) -Force
    Remove-Item -LiteralPath $stateFile -Force -ErrorAction SilentlyContinue
    $null=Finish $all ("S79-RESULT-$hostHash-"+(Get-Date -Format 'yyyyMMdd-HHmmss')+'-reinicio') $path
  } finally { $listener.Stop(); $listener.Close() }
  exit 0
}
# ---- 5b. one-time human attestation (E11-E15), asked ONCE in the console
$attest=[ordered]@{}
$questions=@(@('E11','Este navegador/perfil e de uso individual deste medico?'),@('E12','A TI NAO limpa dados do site ao fechar/deslogar o navegador?'),@('E13','O disco deste computador e cifrado (BitLocker)?'),@('E14','O bloqueio automatico de tela e de 5 minutos ou menos?'),@('E15','O navegador esta atualizado (ultimas 2 versoes estaveis)?'))
foreach($q in $questions){
  $a=''
  if(-not $SkipAttest){ $a=([string](Read-Host ($q[0]+' '+$q[1]+' (s/n; Enter = nao sei)'))).Trim().ToLower() }
  if($a -eq 's' -or $a -eq 'y'){ $attest[$q[0]]='y' } elseif($a -eq 'n'){ $attest[$q[0]]='n' } else { $attest[$q[0]]='' }
}
$script:attestJson=($attest | ConvertTo-Json -Compress)
$stamp=Get-Date -Format 'yyyyMMdd-HHmmss'
$baseName="S79-RESULT-$hostHash-$stamp"
$all=[ordered]@{ suite='nexa-s79-windows-package'; version=2; synthetic=$true; statement='SINTETICO - sem paciente real'; packageHash=$packageHash; startedAt=(Get-Date).ToString('o'); environment=$env_; browsers=[ordered]@{}; restart=$null }
$sleepDone=$false; $anyPath=$null
try{
foreach($b in $Browsers){
  $path=FirstExe $b
  $entry=[ordered]@{ installed=[bool]$path }
  if(-not $path){ $entry.status='NOT_RUN'; $entry.reason='navegador nao instalado'; $all.browsers[$b]=$entry; Write-Host "[$b] nao instalado - NOT_RUN" -ForegroundColor Red; continue }
  if(-not $anyPath){ $anyPath=$path }
  $entry.version=(Get-Item $path).VersionInfo.ProductVersion; $entry.policies=Get-Policies $policyPath[$b]
  $prof=Join-Path $env:TEMP "nexa-s73-profile-$b"; if(Test-Path $prof){ Remove-Item -Recurse -Force $prof }
  $entry.reports=[ordered]@{}
  Write-Host "[$b $($entry.version)] 1/5 testes automaticos (~1-2 min): 10 consultas seguidas, perda de rede, aptidao. Nao feche a janela." -ForegroundColor Cyan
  $script:samples.Clear(); $script:prevCpu=@{}; $script:prevAt=$null; $script:lastSample=Get-Date; $script:sampleProf=$prof
  $script:phase=''; $script:raw=$null; Launch $path $prof '?auto=1'
  $entry.autoCompleted=(Pump { $script:phase -eq 'auto-complete' } $AutoTimeoutS); Snap 'auto' $entry
  $entry.resources=SummarizeSamples; $script:sampleProf=$null
  KillProfile $prof; $null=Pump { -not (ProfileAlive $prof) } 20
  # 2/5 REAL abrupt termination, driven by this script
  Write-Host "[$b] 2/5 encerramento abrupto: gravando e, apos 4 trechos confirmados, o executor encerra o navegador a forca." -ForegroundColor Cyan
  $script:phase=''; $script:acked=0; $script:raw=$null; Launch $path $prof '?phase=kill'
  $okk=Pump { $script:acked -ge 4 } 90
  if($okk){ $entry.killedAtAcked=$script:acked; KillProfile $prof; $null=Pump { -not (ProfileAlive $prof) } 30; Start-Sleep -Seconds 2
    $script:phase=''; $script:raw=$null; Launch $path $prof '?resume=1'; $null=Pump { $script:phase -eq 'm04' } 90; Snap 'kill-resume' $entry; KillProfile $prof; $null=Pump { -not (ProfileAlive $prof) } 20 }
  else { $entry.killTest='NOT_RUN (a gravacao sintetica nao chegou a 4 trechos)'; KillProfile $prof }
  # 3/5 lock screen (needs the person to unlock)
  if(-not $SkipLock){
    $script:phase=''; $script:raw=$null; Launch $path $prof '?phase=lock'
    if(Pump { $script:phase -eq 'lock-ready' } 60){
      Read-Host "[$b] 3/5 bloqueio de tela: a gravacao de 120 s comecou. Pressione ENTER para BLOQUEAR este computador agora; depois desbloqueie com a sua senha"
      $lockAt=[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds(); Start-Process -FilePath 'rundll32.exe' -ArgumentList 'user32.dll,LockWorkStation'
      $done=Pump { $script:phase -eq 'm02' } 240; Snap 'lock' $entry
      $m=$entry.reports['lock'].tests.M02
      if($done -and $m.stamps){ $after=@($m.stamps | Where-Object { $_ -ge $lockAt }); $gap=0; for($i=1;$i -lt $after.Count;$i++){ $gap=[math]::Max($gap,$after[$i]-$after[$i-1]) }
        $entry.lockEvaluation=[ordered]@{ lockRequestedAtEpochMs=$lockAt; chunksAfterLock=$after.Count; maxGapAfterLockMs=$gap; verdict=$(if($after.Count -lt 3){'INCONCLUSIVO (poucos trechos apos o bloqueio)'}elseif($gap -gt 3000){'INTERROMPIDA/ESTRANGULADA durante o bloqueio'}else{'CONTINUOU sem lacuna relevante (tom sintetico; nao prova captacao real do microfone nem audibilidade)'}) } }
      else { $entry.lockEvaluation='NOT_RUN (relatorio do bloqueio nao recebido)' } }
    else { $entry.lockEvaluation='NOT_RUN (gravacao nao iniciou)' }
    KillProfile $prof; $null=Pump { -not (ProfileAlive $prof) } 20
  } else { $entry.lockEvaluation='NOT_RUN (-SkipLock)' }
  # 4/5 suspend/resume: ONLY the first installed browser. The PERSON suspends the computer; this script never sleeps, hibernates, restarts or shuts down anything.
  if(-not $SkipSleep -and -not $sleepDone){
    $sleepDone=$true
    $script:phase=''; $script:raw=$null; Launch $path $prof '?phase=sleep'
    if(Pump { $script:phase -eq 'sleep-ready' } 60){
      Write-Host "[$b] 4/5 SUSPENDER/RETOMAR: uma gravacao sintetica esta rodando. Pressione ENTER aqui e depois SUSPENDA o computador VOCE MESMO (Iniciar > Energia > Suspender, ou feche a tampa). Espere cerca de 30 s, acorde e desbloqueie. Este executor NAO suspende o computador." -ForegroundColor Yellow
      $null=Read-Host "Pressione ENTER (e depois suspenda o computador)"
      $done=Pump { $script:phase -eq 'c04' } 900; Snap 'sleep' $entry
      if(-not $done){ $entry.sleep='NOT_RUN (a pagina nao concluiu a verificacao apos a retomada)' }
    } else { $entry.sleep='NOT_RUN (gravacao nao iniciou)' }
    KillProfile $prof; $null=Pump { -not (ProfileAlive $prof) } 20
  } elseif($SkipSleep){ $entry.sleep='NOT_RUN (-SkipSleep)' } else { $entry.sleep='NOT_RUN (feito somente no primeiro navegador)' }
  # 5/5 real microphone (the only mandatory human step)
  if(-not $SkipMic){
    $script:phase=''; $script:raw=$null; Launch $path $prof ''
    Write-Host "[$b] 5/5 MICROFONE REAL: na janela, clique 'Gravar 5 s', PERMITA o microfone, diga 'teste ficticio, um, dois, tres', clique 'Ouvir gravacao' e marque 'Ouvi a minha frase' se ouviu." -ForegroundColor Yellow
    $null=Read-Host "Pressione ENTER aqui quando terminar (ou para pular)"; $null=Pump { $false } 3; Snap 'mic' $entry
    KillProfile $prof; $null=Pump { -not (ProfileAlive $prof) } 20
  } else { $entry.mic='NOT_RUN (-SkipMic)' }
  $all.browsers[$b]=$entry
  if(-not $KeepProfiles -and (Test-Path $prof)){ Start-Sleep -Seconds 2; Remove-Item -Recurse -Force $prof -ErrorAction SilentlyContinue }
}
# optional restart test: records a synthetic prefix in a profile that SURVIVES the restart; the PERSON restarts the computer (never this script) and then runs RUN-NEXA-S73.cmd -Resume
$reportFile=Join-Path $OutDir ($baseName+'.json')
if($PrepareReboot -and $anyPath){
  $rb=@($all.browsers.Keys | Where-Object { $all.browsers[$_].installed })[0]
  $rprof=Join-Path $env:TEMP "nexa-s73-reboot-$rb"; if(Test-Path $rprof){ Remove-Item -Recurse -Force $rprof }
  $script:phase=''; $script:acked=0; $script:raw=$null; $script:expected=$null; Launch (FirstExe $rb) $rprof '?phase=kill'
  if(Pump { $script:acked -ge 5 } 90){
    KillProfile $rprof; $null=Pump { -not (ProfileAlive $rprof) } 30; Start-Sleep -Seconds 2
    $state=[ordered]@{ version=1; browser=$rb; profile=$rprof; reportFile=$reportFile; expected=$script:expected; hostHash=$hostHash; packageHash=$packageHash; createdAt=(Get-Date).ToString('o') }
    WriteUtf8 (Join-Path $env:TEMP 'nexa-s73-state.json') ($state | ConvertTo-Json -Depth 6)
    $all.restart=[ordered]@{ status='NOT_RUN'; detail='preparado; aguardando o reinicio manual do computador e RUN-NEXA-S73.cmd -Resume' }
  } else { KillProfile $rprof; $all.restart=[ordered]@{ status='NOT_RUN'; detail='a gravacao sintetica nao chegou a 5 trechos' } }
}
$all.finishedAt=(Get-Date).ToString('o')
$file=Finish $all $baseName $anyPath
} finally { $listener.Stop(); $listener.Close() }
Write-Host 'Envie somente o arquivo .json acima (sem audio, sem dados reais). O .md/.html e o resumo de uma pagina para voce ler. Perfis temporarios foram removidos.'
if($PrepareReboot -and $all.restart -and $all.restart.detail -like 'preparado*'){ Write-Host 'REINICIO (manual): reinicie o computador voce mesmo; depois de entrar, de duplo clique em RUN-NEXA-S73.cmd com o argumento -Resume (abra o Prompt de Comando nesta pasta e digite: RUN-NEXA-S73.cmd -Resume).' -ForegroundColor Yellow }
