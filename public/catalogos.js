(()=>{
'use strict';
const host=document.getElementById('premieres');
const root=host?host.attachShadow({mode:'open'}):document;
if(host)root.append(document.getElementById('premiereTemplate').content.cloneNode(true));
const byId=id=>root.getElementById(id);
const source=byId('source'),grid=byId('grid'),statusLine=byId('status'),search=byId('search');
const providers={
 'Streaming ES':'https://tmdb-streaming-services.orkestr.run/api/stremio',
 'TMDB':'https://tmdb.elfhosted.com',
 'Horror':'https://horror.debrid.in',
 'Cinemeta':'https://v3-cinemeta.strem.io'
};
function catalogs(type){
 const movie=type==='movie',suffix=movie?'m':'s';
 const es=['Streaming ES'];
 const rows=[
 [...es,'Estrenos en streaming','estrenos-streaming-es'],
 [...es,'Populares en España','popular-es'],
 [...es,'Mejor valoradas','top-rated-es'],
 [...es,'En español',movie?'peliculas-es':'series-es'],
 [...es,movie?'Cine europeo':'Programas y documentales',movie?'europeas-es':'programas-es'],
 ['TMDB','Tendencias','tmdb.trending'],['TMDB','Últimos lanzamientos','tmdb.latest'],
 ['Horror','Terror · Tendencias','h-sp-trending-'+suffix],
 ['Horror','Terror · Este año','h-sp-year-'+suffix],
 ['Horror','Terror · Slasher','h-sub-slasher-'+suffix],
 ['Cinemeta','Populares','top'],['Cinemeta','Destacadas','imdbRating']
 ];
 for(const [key,name] of Object.entries({netflix:'Netflix',prime:'Prime Video',disney:'Disney+',max:'Max',appletv:'Apple TV+',skyshowtime:'SkyShowtime',filmin:'Filmin',movistar:'Movistar Plus+',flixole:'FlixOlé',rakuten:'Rakuten',rtve:'RTVE Play'}))
 rows.push([...es,name,key+(movie?'-movies':'-series')]);
 return rows;
}
let type='movie',request=0,controller,active=null;
const ttl=3600000,cache=new Map();
const clean=v=>typeof v==='string'||typeof v==='number'?String(v).trim():'';
const normalize=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
function parse(data,kind){
 if(!Array.isArray(data?.metas))throw Error('Formato incorrecto');
 const seen=new Set(),items=[];
 for(const m of data.metas){
  const id=clean(m?.id),name=clean(m?.name);
  if(!name||!id||id.length>120||seen.has(id)||(m.type&&m.type!==kind))continue;
  seen.add(id);
  items.push({name,id,kind,tmdb:clean(m.moviedb_id||m.tmdb_id),poster:clean(m.poster),year:clean(m.releaseInfo)||clean(m.year),rating:clean(m.imdbRating),plot:clean(m.description)});
 }
 if(data.metas.length&&!items.length)throw Error('Sin fichas válidas');
 return items;
}
const video=byId('screen'),message=byId('message'),versions=byId('versions'),season=byId('season'),episode=byId('episode');
let session=0,job,addon='',selected,choices=[],metadata,library;
function safeURL(raw){
 try{const u=new URL(raw);return u.protocol==='https:'&&!u.username&&!u.password?u.href:''}catch{return ''}
}
function versionInfo(text){
 const t=normalize(text);
 const latin=/\b(latino(?:americano)?|latam|latin|lat|es[-_. ](?:419|mx|ar))\b|🇲🇽|🇦🇷/.test(t);
 const cast=/\b(castellano|castilian|cast|es[-_. ]es|espana|espanol de espana|spanish spain)\b/.test(t);
 const spanish=/\b(spa|esp|espanol|spanish)\b|🇪🇸/.test(t);
 const language=cast?0:latin?2:spanish?1:3;
 const quality=/\b(1080[pi]?|full[ ._-]?hd|fhd)\b/.test(t)?0:/\b720p?\b/.test(t)?1:/\b(4k|2160p?|uhd)\b/.test(t)?2:3;
 return {language,quality};
}
function priority(a,b){
 return a.language-b.language||a.quality-b.quality||Number(!!b.torrentio)-Number(!!a.torrentio);
}
function rankSources(entries){
 for(const entry of entries){
  Object.assign(entry,versionInfo(entry.label));
  const prefix=['Castellano','Español · variante sin confirmar','Latino','Idioma sin confirmar'][entry.language];
  const res=['1080','720p','4K',''][entry.quality];
  entry.label=[prefix,res,entry.label].filter(Boolean).join(' · ');
 }
 return entries.sort(priority);
}
function isTorrentio(base){
 return !!base&&new URL(base).origin==='https://torrentio.strem.fun';
}
let syncId=0;
function notice(title,note,login=false){
 byId('providerStatus').textContent=title;
 byId('setupStatus').textContent=note;
 byId('loginLink').hidden=!login;
}
async function syncAccount(){
 const id=++syncId;
 addon='';
 try{
  const result=await json('/api/account/torrentio',AbortSignal.timeout(15000));
  if(id!==syncId)return false;
  if(!result.manifest){
   notice('Torrentio AD · Sin configurar','No hay un proveedor guardado en la cuenta.');
   return false;
  }
  const link=safeURL(result.manifest);
  if(!isTorrentio(link)||!link.endsWith('/manifest.json'))throw Error();
  addon=link.slice(0,-'manifest.json'.length);
  notice('Torrentio AD · Sincronizado','Castellano y 1080p preferentes.');
  return true;
 }catch(e){
  if(id!==syncId)return false;
  if(e.message==='401')notice('Torrentio AD · Inicia sesión','Accede con tu cuenta de Palantir.',true);
  else notice('Torrentio AD · Sin conexión','Vuelve a sincronizar en unos instantes.');
  return false;
 }
}
byId('sync').onclick=syncAccount;
try{sessionStorage.removeItem('palantirPlaybackAddon')}catch{}
window.addEventListener('storage',e=>{
 if(e.key==='palantir_auth_token'||e.key===null){
  addon='';syncId++;
  if(byId('detail').open)byId('detail').close();
  if(e.newValue)syncAccount();
  else notice('Torrentio AD · Inicia sesión','Accede con tu cuenta de Palantir.',true);
 }
});
window.addEventListener('pageshow',()=>syncAccount());
function stopMedia(){
 video.onerror=null;video.onplaying=null;
 video.pause();video.removeAttribute('src');video.load();video.hidden=true;
}
function resetPlayback(){
 session++;job?.abort();job=new AbortController();stopMedia();
 choices=[];versions.replaceChildren();byId('controls').hidden=true;message.textContent='';
 return session;
}
async function json(url,signal){
 const timeout=new AbortController();
 const cancel=()=>timeout.abort();
 if(signal.aborted)cancel();
 signal.addEventListener('abort',cancel,{once:true});
 const timer=setTimeout(cancel,25000);
 try{
 const r=await fetch(url,{signal:timeout.signal,credentials:'same-origin',cache:'no-store',referrerPolicy:'no-referrer',redirect:'error'});
 if(!r.ok)throw Error(String(r.status));
 return await r.json();
 }finally{clearTimeout(timer);signal.removeEventListener("abort",cancel)}
}
function tmdbKey(item,meta){
 const n=item.id.match(/^tmdb:(\d+)$/)?.[1]||item.tmdb||meta?.moviedb_id||meta?.tmdb_id;
 return /^[1-9]\d*$/.test(String(n))?String(n):'';
}
function episodeMap(local,meta){
 const map=new Map();
 function add(s,e){
  s=Number(s);e=Number(e);
  if(!Number.isInteger(s)||s<0||!Number.isInteger(e)||e<1)return;
  if(!map.has(s))map.set(s,new Set());
  map.get(s).add(e);
 }
 for(const [s,rows] of Object.entries(local?.seasons||{}))for(const r of rows)add(s,r.episode);
 for(const v of meta?.videos||[])add(v.season,v.episode??v.number);
 return map;
}
const numeric=(a,b)=>a-b;
async function detail(item){
 const ticket=resetPlayback(),signal=job.signal;
 selected=item;metadata=library=null;
 byId('title').textContent=item.name;
 byId('info').textContent=[item.kind==='movie'?'Película':'Serie',item.year,item.rating&&'★ '+item.rating].filter(Boolean).join(' · ');
 byId('plot').textContent=item.plot||'';
 byId('episodes').hidden=true;byId('retry').hidden=true;byId('signin').hidden=true;
 byId('detail').showModal();byId('detail').scrollTop=0;
 const token=localStorage.getItem('palantir_auth_token');
 if(!token){byId('signin').hidden=false;message.textContent='Inicia sesión en Palantir y vuelve a abrir la ficha.';return}
 message.textContent='Comprobando disponibilidad…';
 try{
  const auth=await json('/api/auth/check',signal);
  if(ticket!==session)return;
  if(!auth.authenticated){byId('signin').hidden=false;message.textContent='Vuelve a iniciar sesión en Palantir.';return}
  await syncAccount();
  if(ticket!==session)return;
  if(!/^(tt\d+|tmdb:\d+)$/.test(item.id))throw Error('id');
  const provider=item.id.startsWith('tt')?'Cinemeta':'TMDB';
  let meta=null,local=null,failed=false;
  try{meta=(await json(providers[provider]+'/meta/'+item.kind+'/'+item.id+'.json',signal)).meta}catch{failed=true}
  if(ticket!==session)return;
  const key=tmdbKey(item,meta);
  if(key){
   try{local=await json('/api/'+item.kind+'/'+key,signal)}
   catch(e){if(e.message!=='404')failed=true}
  }
  if(ticket!==session)return;
  library=local;metadata=meta;
  byId('plot').textContent=item.plot||local?.plot||meta?.description||'';
  if(item.kind==='movie'){await findVersions(failed);return}
  const map=episodeMap(local,meta);
  if(!map.size){message.textContent=failed?'No se han podido consultar los episodios.':'Esta serie aún no tiene episodios identificados.';return}
  byId('episodes').hidden=false;season.replaceChildren();
  for(const s of [...map.keys()].sort((a,b)=>(a===0)-(b===0)||a-b))season.add(new Option(s?'Temporada '+s:'Especiales',s));
  season.onchange=()=>{
   episode.replaceChildren();
   for(const e of [...map.get(Number(season.value))].sort(numeric))episode.add(new Option('Episodio '+e,e));
   findVersions(failed);
  };
  episode.onchange=()=>findVersions(failed);season.onchange();
 }catch{if(ticket===session)message.textContent='No se ha podido identificar la ficha. Vuelve a intentarlo.'}
 finally{if(selected===item&&byId('detail').open)byId('retry').hidden=false}
}
function rowsFor(item,db,s,e){
 return item.kind==='movie'?(db?.links||[]):(db?.seasons?.[s]||[]).filter(r=>Number(r.episode)===Number(e));
}
function streamId(item,meta,s,e){
 const base=item.id.startsWith('tt')?item.id:(/^tt\d+$/.test(meta?.imdb_id)?meta.imdb_id:item.id);
 return item.kind==='series'?base+':'+s+':'+e:base;
}
async function findVersions(partial=false){
 const ticket=resetPlayback(),signal=job.signal,item=selected;
 message.textContent='Buscando versiones…';
 const rows=rowsFor(item,library,season.value,episode.value);
 let addonIssue="";
 const found=rows.filter(r=>r.link).map(r=>({link:r.link,label:['Palantir',r.audio,r.quality,r.info].filter(Boolean).join(' · ').slice(0,125)}));
 if(addon){
  try{
   const id=streamId(item,metadata,season.value,episode.value);
   const answer=await json(addon+'stream/'+item.kind+'/'+id+'.json',signal);
   const torrentio=isTorrentio(addon);
   const seen=new Set();
   for(const r of answer.streams||[]){
    const url=safeURL(r.url);
    if(!url||seen.has(url)||r.behaviorHints?.proxyHeaders)continue;
    const desc=[r.name,r.title||r.description].filter(Boolean).join(' · ');
    if(torrentio&&!/\[AD\+\]/i.test(r.name||''))continue;
    seen.add(url);
    const label=(torrentio?'Torrentio AD':'Complemento')+' · '+desc.replace(/https?:\/\/\S+/gi,'').replace(/\s+/g,' ').slice(0,320);
    found.push({url,label,torrentio});
   }
   if(torrentio&&!seen.size)addonIssue='Torrentio AD no ha devuelto versiones listas para reproducir. ';
  }catch{partial=true;addonIssue='No se pudo consultar el complemento. '}
 }
 if(ticket!==session)return;
 choices=rankSources(found);
 if(!choices.length){
  message.textContent=addonIssue+(partial?'No se pudieron consultar todas las fuentes. ':'')+'Sin vídeo compatible para esta selección.'+(!addon?' Revisa la sincronización de tu cuenta.':'');
  return;
 }
 choices.forEach((v,i)=>versions.add(new Option((i+1)+' · '+v.label,i)));
 byId('controls').hidden=false;
 message.textContent=addonIssue+(partial?'Algunas fuentes no han respondido. ':'')+'Prioridad: castellano y 1080p. Comprueba el audio al reproducir.';
}
function cancelPlay(){
 session++;job?.abort();job=new AbortController();stopMedia();message.textContent='';
}
async function playHere(){
 const choice=choices[Number(versions.value)];
 if(!choice)return;
 cancelPlay();
 const ticket=session,signal=job.signal;
 message.textContent='Preparando el vídeo…';
 try{
  let src=choice.url;
  if(choice.link){
   const response=await json('/api/resolve?link='+encodeURIComponent(choice.link),signal);
   if(ticket!==session)return;
   if(!response.debrid_unlocked){message.textContent='AllDebrid no ha desbloqueado esta fuente. Comprueba tu conexión en Palantir o elige otra versión.';return}
   src=safeURL(response.stream_url);
  }
  if(!src)throw Error();
  video.hidden=false;
  video.onerror=()=>{if(ticket===session&&video.error)message.textContent='El navegador no puede leer esta versión. Prueba otra fuente o formato.'};
  video.onplaying=()=>{if(ticket===session)message.textContent='Reproduciendo en Palantir'};
  video.src=src;video.scrollIntoView({block:'nearest'});
  await video.play();
 }catch(err){
  if(ticket===session)message.textContent=err.name==='NotAllowedError'?'Pulsa ▶ en el vídeo para empezar.':'No se pudo iniciar esta versión. Prueba otra fuente.';
 }
}
versions.onchange=cancelPlay;byId('play').onclick=playHere;
byId('detail').onclose=()=>{resetPlayback();selected=null;library=metadata=null};
byId('retry').onclick=()=>detail(selected);
function render(){
 if(!active)return;
 const q=normalize(search.value.trim());
 const items=active.items.filter(m=>(!host||type==='all'||type===m.kind)&&normalize(m.name).includes(q));
 statusLine.textContent=(active.stale?'No se pudo actualizar. Última copia · ':'')+active.provider+' · '+items.length+' de '+active.items.length+' · Consulta '+new Date(active.time).toLocaleString('es-ES',{dateStyle:'short',timeStyle:'short'})+' · Actualización cada hora';
 if(host){
  const count=k=>active.items.filter(m=>m.kind===k).length;
  statusLine.textContent=(active.warning||'')+count('movie')+' películas · '+count('series')+' series · Streaming ES · '+new Date(active.time).toLocaleTimeString('es-ES',{hour:'2-digit',minute:'2-digit'});
 }
 grid.replaceChildren();
 if(!items.length){grid.textContent=q?'No hay coincidencias en esta lista.':'El proveedor no ha devuelto títulos.';return}
 for(const item of items){
  const card=document.createElement('button');card.className='card';
  card.innerHTML='<span class="card-poster-wrap"></span><span class="card-body"><strong class="card-title"></strong><span class="card-meta"></span></span>';
  const wrap=card.firstChild;
  wrap.textContent='PALANTIR';
  if(/^https:\/\//i.test(item.poster)){
   const img=new Image();img.loading='lazy';img.decoding='async';img.alt='';img.referrerPolicy='no-referrer';
   img.onerror=()=>wrap.replaceChildren('PALANTIR');img.src=item.poster;wrap.replaceChildren(img);
  }
  card.querySelector('strong').textContent=item.name;
  card.querySelector('.card-meta').textContent=[host?(item.kind==='movie'?'Película':'Serie'):'',item.year,item.rating&&'★ '+item.rating].filter(Boolean).join(' · ');
  card.onclick=()=>detail(item);grid.append(card);
 }
}
async function loadPremieres(force=false){
 if(host.hidden)return;
 if(!force&&active&&Date.now()-active.time<ttl&&!active.warning){render();return}
 const version=++request;
 controller?.abort();controller=new AbortController();
 const signal=controller.signal;
 statusLine.textContent='Consultando estrenos de cine y series…';
 const timer=setTimeout(()=>{if(version===request)controller.abort()},15000);
 const kinds=['movie','series'];
 const lists=await Promise.allSettled(kinds.map(async kind=>{
  const url=providers['Streaming ES']+'/catalog/'+kind+'/estrenos-streaming-es.json';
  const res=await fetch(url,{signal,credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer'});
  if(!res.ok)throw Error();
  const items=parse(await res.json(),kind);
  if(!items.length)throw Error();
  return items;
 }));
 clearTimeout(timer);
 if(version!==request)return;
 const notices=[];
 const [movies,shows]=lists.map((r,j)=>{
  if(r.status==='fulfilled')return r.value;
  const previous=active?.items.filter(x=>x.kind===kinds[j])||[];
  notices.push((j?'Series':'Películas')+(previous.length?' · última copia disponible. ':' · fuente no disponible. '));
  return previous;
 });
 const items=[];
 for(let n=0;n<Math.max(movies.length,shows.length);n++){
  if(movies[n])items.push(movies[n]);
  if(shows[n])items.push(shows[n]);
 }
 active={items,warning:notices.join(''),provider:'Streaming ES',time:Date.now()};
 render();
}
async function load(force=false){
 if(host)return loadPremieres(force);
 const version=++request;
 controller?.abort();controller=new AbortController();
 const {signal}=controller,kind=type;
 const [provider,,id]=catalogs(kind)[Number(source.value)];
 const url=providers[provider]+'/catalog/'+kind+'/'+id+'.json';
 const prev=cache.get(url);
 active=prev||null;
 if(prev){render();if(!force&&Date.now()-prev.time<ttl)return}
 else grid.replaceChildren();
 statusLine.textContent='Consultando '+provider+'…';
 const timer=setTimeout(()=>{if(version===request)controller.abort()},15000);
 try{
  const res=await fetch(url,{signal,credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer'});
  if(!res.ok)throw Error('Respuesta incorrecta');
  const items=parse(await res.json(),kind);
  if(version!==request)return;
  if(!items.length&&prev?.items.length)throw Error('Respuesta vacía');
  active={provider,time:Date.now(),items};cache.set(url,active);render();
 }catch{
  if(version!==request)return;
  if(prev){active={...prev,stale:true};render()}
  else statusLine.textContent='No se ha podido cargar '+provider+'. Pulsa Actualizar o elige otro catálogo.';
 }finally{clearTimeout(timer)}
}
function switchType(next){
 const selected=source.value||'0';type=next;
 for(const id of ['movie','series'])byId(id).setAttribute('aria-pressed',String(type===id));
 source.replaceChildren();
 catalogs(type).forEach(([p,label],i)=>source.add(new Option(label+' · '+p,String(i))));
 source.value=selected;search.value='';load();
}
byId('movie').onclick=()=>switchType('movie');byId('series').onclick=()=>switchType('series');
source.onchange=()=>{search.value='';load()};search.oninput=render;byId('refresh').onclick=()=>load(true);
function refreshIfDue(){if(!document.hidden&&(!active||Date.now()-active.time>=ttl))load(true)}
document.addEventListener('visibilitychange',refreshIfDue);
setInterval(refreshIfDue,ttl);
if(!host)switchType('movie');
else {
 type='all';
 const original=loadCatalog;
 const legacy=document.querySelector('main.container');
 const input=document.getElementById('searchInput'),placeholder=input.placeholder;
 const filters=['all','movie','series'];
 for(const key of filters)byId(key).onclick=()=>{
  type=key;
  for(const name of filters)byId(name).setAttribute('aria-pressed',String(name===type));
  render();
 };
 currentCategory='estrenos';
 loadCatalog=async function(category,page=1){
  const show=category==='estrenos';
  host.hidden=!show;legacy.style.display=show?'none':'';
  input.placeholder=show?'Buscar en estrenos…':placeholder;
  if(!show){
   request++;controller?.abort();
   const result=original(category,page);
   if(category==='novedades')document.getElementById('sectionTitle').textContent='Archivo de Palantir';
   return result;
  }
  catalogRequest?.abort();
  search.value=input.value;
  if(active)render();
  if(!controller||active||controller.signal.aborted)await loadPremieres();
  await syncAccount();
 };
}
})();
