/* NEXA auth persistence v2 — login com prazo.
 * Sem "manter conectado": o acesso vale só nesta aba (sessionStorage): recarregar mantém, fechar a aba encerra.
 * Com "manter conectado": vale neste aparelho (localStorage).
 * Nos dois casos termina depois de OCIOSO sem uso ou TOTAL desde a entrada. Acesso guardado sem prazo (versões antigas) é descartado.
 */
(function(){
  'use strict';
  if(window.nexaAuthSession)return;
  const REMEMBER_KEY='nexa.auth.remember.v1';
  const AUTH_KEY='sb-fmkrcieubrlltiggyauc-auth-token';
  const PRAZO_KEY='nexa.auth.prazo.v1';
  const HORA=3600000,OCIOSO=12*HORA,TOTAL=24*HORA,FOLGA=5*60000;
  const ephemeral=new Map();
  let remember=false,encerrada=false,prazo=null;

  const loja=nome=>{try{return (nome==='local'?localStorage:sessionStorage)||null}catch{return null}};
  const ler=(nome,key)=>{try{return loja(nome)?.getItem(key)??null}catch{return null}};
  const gravar=(nome,key,value)=>{try{const s=loja(nome);if(!s)return false;s.setItem(key,value);return true}catch{return false}};
  const apagar=(nome,key)=>{try{loja(nome)?.removeItem(key)}catch{}};
  const onde=()=>remember?'local':'aba';
  const lerPrazo=()=>{try{const p=JSON.parse(ler(onde(),PRAZO_KEY));return p&&Number.isFinite(p.login)&&Number.isFinite(p.uso)?p:null}catch{return null}};
  const gravarPrazo=p=>{prazo=p;gravar(onde(),PRAZO_KEY,JSON.stringify(p))};
  /* 'ocioso' | 'total' | '' (dentro do prazo). Relógio que voltou no tempo não estende o acesso. */
  const vencido=(p,agora)=>agora-p.uso>=OCIOSO||p.uso-agora>FOLGA?'ocioso':agora-p.login>=TOTAL||p.login-agora>FOLGA?'total':'';

  remember=ler('local',REMEMBER_KEY)==='1';
  // Upgrade from the previous always-persistent client to explicit opt-in.
  if(!remember)apagar('local',AUTH_KEY);
  /* Aba reaberta, restaurada ou duplicada traz o sessionStorage de volta: sem "manter conectado", só recarregar continua. */
  const recarregou=()=>{try{return performance.getEntriesByType('navigation')[0]?.type==='reload'}catch{return false}};
  if(!remember&&!recarregou())for(const key of [AUTH_KEY,PRAZO_KEY])apagar('aba',key);
  prazo=lerPrazo();
  if(ler(onde(),AUTH_KEY)!==null&&(!prazo||vencido(prazo,Date.now()))){
    encerrada=true;
    for(const nome of ['local','aba'])for(const key of [AUTH_KEY,PRAZO_KEY])apagar(nome,key);
    apagar('local',REMEMBER_KEY);
    remember=false;prazo=null;
  }

  const storage={
    getItem(key){
      if(ephemeral.has(key))return ephemeral.get(key);
      return ler(onde(),key);
    },
    setItem(key,value){
      if(key===AUTH_KEY&&!(prazo=lerPrazo()||prazo)){const agora=Date.now();gravarPrazo({login:agora,uso:agora})}
      if(gravar(onde(),key,value))ephemeral.delete(key);else ephemeral.set(key,value);
    },
    removeItem(key){
      ephemeral.delete(key);apagar('local',key);apagar('aba',key);
    }
  };
  /* Chamado ao entrar (ou ao definir a senha): recomeça o prazo e leva o acesso para o lugar escolhido. */
  function setRemembered(value){
    const saved=storage.getItem(AUTH_KEY),agora=Date.now();
    remember=value===true;encerrada=false;
    for(const nome of ['local','aba'])for(const key of [AUTH_KEY,PRAZO_KEY])apagar(nome,key);
    if(remember)gravar('local',REMEMBER_KEY,'1');else apagar('local',REMEMBER_KEY);
    gravarPrazo({login:agora,uso:agora});
    if(saved!==null)storage.setItem(AUTH_KEY,saved);
    return remember;
  }
  function clear(){
    remember=false;prazo=null;
    ephemeral.clear();
    apagar('local',REMEMBER_KEY);
    for(const nome of ['local','aba'])for(const key of [AUTH_KEY,PRAZO_KEY])apagar(nome,key);
  }
  /* Uso do médico (toque, tecla ou gravação). Não ressuscita um acesso já vencido. */
  function tocar(agora=Date.now()){
    const p=lerPrazo()||prazo;
    if(!p||vencido(p,agora)||agora-p.uso<60000)return;
    gravarPrazo({...p,uso:agora});
  }
  function estado(agora=Date.now()){const p=lerPrazo()||prazo;return p?vencido(p,agora):''}
  window.nexaAuthSession={
    storage,setRemembered,clear,tocar,estado,
    usadoHa(agora=Date.now()){const p=lerPrazo()||prazo;return p?agora-p.uso:Infinity},
    get remembered(){return remember},
    get encerrada(){return encerrada}
  };
})();
