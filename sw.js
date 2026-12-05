const BUILD_ID="9d4587c1d34f16eef70f";
importScripts("./assets-manifest.9d4587c1d34f16eef70f.js");
self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('message',e=>{if(e.data?.type==='build-version')e.ports[0]?.postMessage(BUILD_ID);});
self.addEventListener('fetch',e=>{
  const url=new URL(e.request.url),base=new URL(self.registration.scope);
  if(url.origin!==base.origin)return;
  const name=url.pathname.slice(base.pathname.length),asset=self.GAME_ASSETS[name];
  if(asset)e.respondWith(assemble(e.request,asset,name,e.clientId));
});
async function notify(id,data){const client=id?await self.clients.get(id):null;if(client)client.postMessage(data);}
async function assemble(req,asset,name,clientId){
  let start=0,end=asset.size-1;const range=req.headers.get('Range');
  if(range){const m=/^bytes=(\d+)-(\d*)$/.exec(range);
    if(!m)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+asset.size}});
    start=Number(m[1]);end=m[2]?Math.min(Number(m[2]),end):end;
    if(start>end)return new Response(null,{status:416});}
  let offset=0;const selected=[];
  for(const p of asset.parts){const last=offset+p.size-1;
    if(offset<=end&&last>=start)selected.push({...p,from:Math.max(0,start-offset),to:Math.min(p.size,end-offset+1)});offset+=p.size;}
  let i=0,total=0;
  const stream=new ReadableStream({async pull(c){
    if(i===selected.length){c.close();return;}
    try{const p=selected[i++],r=await fetch(new URL(p.file,self.registration.scope));
      if(!r.ok)throw Error('Missing game part: '+p.file);
      const b=await r.arrayBuffer();if(b.byteLength!==p.size)throw Error('Truncated game part: '+p.file);
      const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',b))].map(x=>x.toString(16).padStart(2,'0')).join('');
      if(hash!==p.sha256)throw Error('Corrupt game part: '+p.file);
      c.enqueue(new Uint8Array(b,p.from,p.to-p.from));total+=p.to-p.from;
      await notify(clientId,{type:'game-progress',name,loaded:total,total:end-start+1});
    }catch(err){c.error(err);await notify(clientId,{type:'game-error',message:err.message});}
  }});
  const headers={'Content-Type':'application/x-shockwave-flash','Content-Length':String(end-start+1),'Accept-Ranges':'bytes'};
  if(range)headers['Content-Range']='bytes '+start+'-'+end+'/'+asset.size;
  return new Response(stream,{status:range?206:200,headers});
}