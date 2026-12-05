const query=new URLSearchParams(location.search);
const qa=query.has('qa');
const queued=JSON.parse(sessionStorage.getItem('henryNext')||'null');
const requested=Number(query.get('boot'));
const boot=queued||(qa&&query.has('boot')&&Number.isInteger(requested)&&requested>=0&&requested<=5?{game:requested,skip:true}:null);
sessionStorage.removeItem('henryNext');
const status=document.querySelector('#status'),loading=document.querySelector('#loading'),screen=document.querySelector('#game');
const progress=document.querySelector('#progress'),fill=document.querySelector('#fill'),details=document.querySelector('#details');
let texts={},ready=false,failed=false,build,assets={},loadPlan=[],received=new Map(),preparingSince=Date.now();
function updateProgress(preparing=false){
  if(failed)return;
  const total=loadPlan.reduce((n,name)=>n+(assets[name]?.size||0),0);
  const loaded=loadPlan.reduce((n,name)=>n+Math.min(received.get(name)||0,assets[name]?.size||0),0);
  const percent=total?Math.floor(loaded/total*100):0;
  loading.classList.toggle('preparing',preparing);
  status.textContent=preparing?'Preparing game…':'Loading… '+percent+'%';
  fill.style.width=percent+'%';
  progress.setAttribute('aria-valuemin','0');progress.setAttribute('aria-valuemax','100');progress.setAttribute('aria-valuenow',String(percent));
  progress.setAttribute('aria-valuetext',percent+'% of game files downloaded'+(preparing?'; preparing game':''));
  details.textContent=percent+'% downloaded'+(preparing?' · decoding original game files':'');
  preparingSince=Date.now();
}
function startProgress(names){loadPlan=names;received=new Map();updateProgress(false);}
setInterval(()=>{if(!loading.hidden&&!failed&&loading.classList.contains('preparing')&&loadPlan.length){
  const seconds=Math.floor((Date.now()-preparingSince)/1000);
  details.textContent=details.textContent.split(' · ')[0]+' · preparing '+Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
}},1000);
window.henryIsMenuShell=()=>!(boot&&boot.game>=0&&boot.game<4);
window.henryBootGame=()=>boot&&Number.isInteger(boot.game)?boot.game:-1;
window.henryBootMenu=()=>boot&&Number.isInteger(boot.menu)?boot.menu:-1;
window.henryBootSkip=()=>Boolean(boot&&boot.skip);
window.henryTestMode=()=>qa;
window.henryOpenGame=(id,skip=false)=>{sessionStorage.setItem('henryNext',JSON.stringify({game:id,skip}));location.reload();};
window.henryReturnToMenu=bg=>{sessionStorage.setItem('henryNext',JSON.stringify({menu:bg}));location.reload();};
window.henryReadText=name=>texts[name]||'';
window.henryMetrics=m=>{document.querySelector('#metrics').textContent=JSON.stringify(m);};
window.henryClickTrace=m=>console.log('GAME POINTER '+m);
function showLoading(chapter){
  const names=chapter==='Completing the Mission'?['HenryCtM.swf','HenryCtM2.swf']:['HenryFtC.swf'];
  if(ready||loadPlan.join()!==names.join())startProgress(names);
  ready=false;loading.hidden=false;
}
function gameReady(){ready=true;loading.hidden=true;console.log('Original game render ready');}
function fail(message){failed=true;loading.hidden=false;loading.classList.remove('preparing');progress.hidden=true;details.textContent='';status.textContent='Unable to load the game. Reload the page to retry.';console.error(message);}
window.henryGameReady=window.henryChapterReady=gameReady;
window.henryChapterLoading=showLoading;
window.henryLoadError=fail;
window.addEventListener('error',e=>{if(!ready)fail(e.error||e.message);});
window.addEventListener('unhandledrejection',e=>{if(!ready)fail(e.reason);});
navigator.serviceWorker?.addEventListener('message',e=>{
  if(e.data.type==='game-error')fail(e.data.message);
  if(e.data.type==='game-progress'){
    const {name,loaded,total}=e.data;
    if(loadPlan.includes(name)&&!ready){received.set(name,Math.max(received.get(name)||0,loaded));updateProgress(loaded===total);}
    if(loaded===total)console.log('Verified and assembled '+name);
  }
});
async function controllerVersion(){
  const controller=navigator.serviceWorker.controller;if(!controller)return null;
  return new Promise(resolve=>{const channel=new MessageChannel();const timer=setTimeout(()=>resolve(null),1000);
    channel.port1.onmessage=e=>{clearTimeout(timer);resolve(e.data);};
    controller.postMessage({type:'build-version'},[channel.port2]);});
}
async function prepare(){
  if(!('serviceWorker'in navigator))throw Error('Service workers are required.');
  build=await(await fetch('build-info.json',{cache:'no-store'})).json();
  await navigator.serviceWorker.register('./sw.js?build='+build.id,{updateViaCache:'none'});
  const deadline=Date.now()+30000;
  while(await controllerVersion()!==build.id){if(Date.now()>deadline)throw Error('The current game loader did not activate.');await new Promise(r=>setTimeout(r,100));}
  const manifest=await(await fetch('assets-manifest.json',{cache:'no-store'})).json();
  if(manifest.build!==build.id)throw Error('The game manifest changed. Reload the page to retry.');
  assets=manifest.assets;startProgress([window.henryIsMenuShell()?'HenryMenu.swf':'Henry.swf']);
  await Promise.all(['btb','etp','std','ita','ftc','ctm'].map(async n=>{const r=await fetch(n+'_english.txt');if(!r.ok)throw Error('Missing subtitles');texts[n+'_english.txt']=await r.text();}));
  const player=RufflePlayer.newest().createPlayer();screen.append(player);window.player=player;
  player.ruffle().traceObserver=m=>console.log('GAME:',m);
  await player.ruffle().load({url:window.henryIsMenuShell()?'HenryMenu.swf':'Henry.swf',playerRuntime:'air',autoplay:'on',
    quality:'high',preferredRenderer:'webgl',allowScriptAccess:true,logLevel:qa?'info':'warn',letterbox:'on',scale:'showAll',
    forceScale:true,splashScreen:false,contextMenu:'off',unmuteOverlay:'hidden'});
  if(qa)console.log('Game build '+build.id);
}
prepare().catch(fail);
if(qa){
  document.body.classList.add('debug');const panel=document.createElement('nav');
  panel.style='position:fixed;bottom:0;left:0;z-index:7;background:black';
  for(const [id,name]of ['BtB','EtP','StD','ItA','FtC','CtM'].entries()){
    const b=document.createElement('button');b.textContent='Test '+name;
    b.onclick=()=>window.player.ruffle().callExternalInterface('portChapter',id);panel.append(b);
  }document.body.append(panel);
  const inspect=document.createElement('button');inspect.textContent='Inspect map';inspect.style='position:fixed;top:24px;right:0;z-index:7';
  inspect.onclick=()=>{const data=JSON.parse(window.player.ruffle().callExternalInterface('portInspect'));
    let p=document.querySelector('#map-inspection')||document.body.appendChild(Object.assign(document.createElement('pre'),{id:'map-inspection'}));
    p.style='position:fixed;left:0;top:30px;z-index:10;max-height:55vh;max-width:100vw;overflow:auto;background:black;color:white;font-size:11px';
    p.textContent=JSON.stringify(data.filter(x=>/Map|map|path|butt|^[a-z][0-9]$/.test(x.name)||x.click),null,2);};
  document.body.append(inspect);
}
