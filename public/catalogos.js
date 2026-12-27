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
let session=0,job,addon='',selected,choices=[],metadata;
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
 const r=await fetch(url,{signal:timeout.signal,credentials:'same-origin',cache:'no-store',referrerPolicy:'no-referrer',redirect:url.startsWith(providers.Cinemeta+'/catalog/')?'follow':'error'});
 if(!r.ok)throw Error(String(r.status));
 return await r.json();
 }finally{clearTimeout(timer);signal.removeEventListener("abort",cancel)}
}
function episodeMap(meta){
 const map=new Map();
 function add(s,e){
  s=Number(s);e=Number(e);
  if(!Number.isInteger(s)||s<0||!Number.isInteger(e)||e<1)return;
  if(!map.has(s))map.set(s,new Set());
  map.get(s).add(e);
 }

 for(const v of meta?.videos||[])add(v.season,v.episode??v.number);
 return map;
}
const numeric=(a,b)=>a-b;
async function detail(item){
 const ticket=resetPlayback(),signal=job.signal;
 selected=item;metadata=null;updatePending();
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
  let meta=null,failed=false;
  try{meta=(await json(providers[provider]+'/meta/'+item.kind+'/'+item.id+'.json',signal)).meta}catch{failed=true}
  if(ticket!==session)return;
  if(item.kind==='series'&&!episodeMap(meta).size){
   const other=item.id.startsWith('tt')?'TMDB':'Cinemeta';
   const alt=other==='TMDB'?(item.tmdb||meta?.moviedb_id?'tmdb:'+(item.tmdb||meta.moviedb_id):item.id):meta?.imdb_id;
   if(alt)try{
    const extra=(await json(providers[other]+'/meta/series/'+alt+'.json',signal)).meta;
    if(extra?.videos?.length){meta={...meta,...extra};failed=false}
   }catch{failed=true}
  }
  if(ticket!==session)return;
  metadata=meta;
  byId('plot').textContent=item.plot||meta?.description||'';
  if(item.kind==='movie'){await findVersions(failed);return}
  const map=episodeMap(meta);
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
function streamId(item,meta,s,e){
 const base=item.id.startsWith('tt')?item.id:(/^tt\d+$/.test(meta?.imdb_id)?meta.imdb_id:item.id);
 return item.kind==='series'?base+':'+s+':'+e:base;
}
async function findVersions(partial=false){
 const ticket=resetPlayback(),signal=job.signal,item=selected;
 message.textContent='Buscando versiones…';
 const found=[];let addonIssue="";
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
  const src=choice.url;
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
byId('detail').onclose=()=>{resetPlayback();selected=null;metadata=null};
byId('retry').onclick=()=>detail(selected);
function render(){
 if(!active)return;
 const q=normalize(search.value.trim());
 const items=active.items.filter(m=>(!host||type==='all'||type===m.kind)&&normalize(m.name).includes(q));
 statusLine.textContent=(active.stale?'No se pudo actualizar. Última copia · ':'')+active.provider+' · '+items.length+' de '+active.items.length+' · Consulta '+new Date(active.time).toLocaleString('es-ES',{dateStyle:'short',timeStyle:'short'})+' · Actualización cada hora';
 if(host){
  const count=k=>items.filter(m=>m.kind===k).length;
  statusLine.textContent=[active.warning,count('movie')+' películas',count('series')+' series',active.provider].filter(Boolean).join(' · ');
 }
 grid.replaceChildren();
 if(!items.length){grid.textContent=page==='watchlist'&&!q?'Guarda títulos desde sus fichas para verlos aquí.':q||query?'No hay coincidencias en esta lista.':'El proveedor no ha devuelto títulos.';return}
 let ranks={movie:0,series:0};
 for(const item of items){
  const card=document.createElement('button');card.className='card';
  card.innerHTML='<span class="card-poster-wrap"></span><span class="card-body"><strong class="card-title"></strong><span class="card-meta"></span></span>';
  const wrap=card.firstChild;
  wrap.textContent='PALANTIR';
  if(/^https:\/\//i.test(item.poster)){
   const img=new Image();img.loading='lazy';img.decoding='async';img.alt='';img.referrerPolicy='no-referrer';
   img.onerror=()=>wrap.replaceChildren('PALANTIR');img.src=item.poster;wrap.replaceChildren(img);
  }
  card.querySelector('strong').textContent=(page==='top10'&&!query?'#'+(++ranks[item.kind])+' · ':'')+item.name;
  card.querySelector('.card-meta').textContent=[host?(item.kind==='movie'?'Película':'Serie'):'',item.year,item.rating&&'★ '+item.rating].filter(Boolean).join(' · ');
  card.onclick=()=>detail(item);grid.append(card);
 }
}
const genres={Action:'Acción',Adventure:'Aventura',Animation:'Animación',Biography:'Biografía',Comedy:'Comedia',Crime:'Crimen',Documentary:'Documental',Drama:'Drama',Family:'Familiar',Fantasy:'Fantasía',History:'Historia',Horror:'Terror',Mystery:'Misterio',Romance:'Romance','Sci-Fi':'Ciencia ficción',Sport:'Deporte',Thriller:'Thriller',War:'Bélico',Western:'Wéstern'};
const topics={a24:'A24',asian:'Terror asiático',cult:'Cine de culto',gems:'Joyas ocultas',jhorror:'Terror japonés','sub-psychological':'Terror psicológico','sub-whodunit':'Misterios y detectives'};
const titles={estrenos:'Estrenos en streaming',pelis:'Películas',series:'Series',colecciones:'Colecciones',top10:'Top 10 en España',novedades:'Novedades de TMDB',watchlist:'Pendientes'};
const hints={estrenos:'Nuevas incorporaciones a plataformas en España.',pelis:'Elige una lista, una plataforma o un género.',series:'Elige una lista, una plataforma o un género.',colecciones:'Explora por plataforma o por tema.',top10:'Los diez primeros títulos de la lista de populares de Streaming ES para cada formato.',novedades:'Últimos lanzamientos de cine y televisión.',watchlist:'Tu lista en este navegador. Las fichas se consultan en Stremio.'};
let page='',query='',offset=0,more=false;
function keyOf(m){return m.kind+':'+(m.tmdb?'tmdb:'+m.tmdb:m.id)}
function pending(){
 let data=[];
 try{data=JSON.parse(localStorage.getItem('palantir_watchlist')||'[]')}catch{}
 if(!Array.isArray(data))return [];
 return data.filter(m=>m&&(m.id||m.tmdb)).map(m=>({...m,id:m.id||'tmdb:'+m.tmdb,kind:m.kind||m.type||'movie',name:m.name||m.title||'Sin título'}));
}
function updatePending(){
 const badge=document.getElementById('watchlistCountBadge'),list=pending();
 if(badge){badge.textContent=list.length;badge.style.display=list.length?'inline-block':'none'}
 if(selected)byId('saveTitle').textContent=list.some(m=>keyOf(m)===keyOf(selected)||m.id===selected.id&&m.kind===selected.kind)?'Quitar de pendientes':'+ Guardar en pendientes';
}
byId('saveTitle').onclick=()=>{
 if(!selected)return;
 const list=pending(),idx=list.findIndex(m=>keyOf(m)===keyOf(selected)||m.id===selected.id&&m.kind===selected.kind);
 if(idx<0)list.unshift({...selected,title:selected.name,type:selected.kind});else list.splice(idx,1);
 try{localStorage.setItem('palantir_watchlist',JSON.stringify(list))}catch{message.textContent='No se ha podido guardar la lista en este navegador.';return}
 updatePending();if(page==='watchlist')load();
};
window.addEventListener('storage',e=>{if(e.key==='palantir_watchlist'){updatePending();if(page==='watchlist')load()}});
function plan(){
 const kinds=page==='pelis'?['movie']:page==='series'?['series']:['movie','series'];
 const pick=source.value,skip=offset?'skip='+offset:'';
 if(query)return kinds.flatMap(k=>[['Cinemeta',k,'top','search='+encodeURIComponent(query)],['TMDB',k,'tmdb.search','search='+encodeURIComponent(query)]]);
 return kinds.flatMap(k=>{
  if(pick.startsWith('topic-')){
   const t=pick.slice(6);
   return k==='series'?[]:[['Horror',k,'h-'+(t.startsWith('sub-')?t:'sp-'+t)+'-m','']];
  }
  if(pick.startsWith('genre-'))return [['Cinemeta',k,'top',['genre='+pick.slice(6),skip].filter(Boolean).join('&')]];
  const n=page==='estrenos'?0:page==='top10'?1:page==='novedades'?6:Number(pick||1);
  const [provider,,id]=catalogs(k)[n];
  return [[provider,k,id,skip]];
 });
}
async function loadSection(force=false,append=false){
 if(host.hidden)return;
 const version=++request;
 controller?.abort();controller=new AbortController();
 const signal=controller.signal;
 if(!append){offset=0;active=null;grid.replaceChildren()}
 byId('more').hidden=true;
 if(page==='watchlist'){
  active={items:pending(),provider:'Este navegador',time:Date.now()};render();return;
 }
 const specs=plan();
 statusLine.textContent='Consultando '+[...new Set(specs.map(x=>x[0]))].join(' y ')+'…';
 const notices=new Set();
 const results=await Promise.all(specs.map(async ([p,k,id,extra])=>{
  const url=providers[p]+'/catalog/'+k+'/'+id+(extra?'/'+extra:'')+'.json';
  const prev=cache.get(url);
  if(!force&&prev&&Date.now()-prev.time<ttl)return prev.items;
  try{
   let entries;
   if(p==='Cinemeta'&&extra.startsWith('genre=')){
    const genre=extra.split('&')[0].slice(6);
    try{
     entries=parse(await json(url,signal),k);
     if(!entries.length&&!offset)throw Error();
    }catch(error){
     if(signal.aborted)throw error;
     const base=providers[p]+'/catalog/'+k+'/'+id;
     const alternate=offset?base+'/skip='+offset+'&genre='+genre+'.json':base+'/'+extra+'&skip=0.json';
     try{
      entries=parse(await json(alternate,signal),k);
      if(!entries.length&&!offset)throw Error();
     }catch(error){
      if(signal.aborted)throw error;
      if(genre==='Horror'&&!offset){
       const horror=providers.Horror+'/catalog/'+k+'/h-sp-trending-'+(k==='movie'?'m':'s')+'.json';
       entries=parse(await json(horror,signal),k);
       if(entries.length){notices.add('Tendencias de Horror');return entries}
      }
      const data=await json(base+(offset?'/skip='+offset:'')+'.json',signal);
      entries=parse({metas:data.metas.filter(m=>m.genres?.includes(genre))},k);
      if(!entries.length)throw error;
      notices.add('Género filtrado entre los populares de Cinemeta');
     }
    }
   }else entries=parse(await json(url,signal),k);
   if(signal.aborted)return [];
   if(!entries.length&&prev?.items.length)throw Error();
   if(cache.size>=100)cache.delete(cache.keys().next().value);
   cache.set(url,{time:Date.now(),items:entries});
   return entries;
  }catch{
   notices.add(p+(prev?' · última copia disponible':' · sin respuesta'));
   return prev?.items||[];
  }
 }));
 if(version!==request)return;
 const items=append?[...active.items]:[],before=items.length;
 const identities=new Set();
 function identitiesFor(m){
  const keys=[keyOf(m),m.kind+':'+m.id];
  const year=m.year?.match(/^(?:19|20)\d{2}/)?.[0];
  if(query&&year)keys.push(m.kind+':title:'+normalize(m.name)+':'+year);
  return keys;
 }
 for(const item of items)for(const key of identitiesFor(item))identities.add(key);
 const limit=page==='top10'&&!query?10:Math.max(...results.map(a=>a.length));
 for(let n=0;n<limit;n++)for(const list of results){
  const m=list[n];if(!m)continue;
  const keys=identitiesFor(m);
  if(keys.some(key=>identities.has(key)))continue;
  for(const key of keys)identities.add(key);
  items.push(m);
 }
 if(query)items.sort((a,b)=>Number(normalize(b.name)===normalize(query))-Number(normalize(a.name)===normalize(query)));
 const added=items.length-before;
 const paged=specs.length===1&&!query&&['Streaming ES','Cinemeta','TMDB'].includes(specs[0][0])&&['pelis','series'].includes(page);
 if(added)offset+=specs[0][0]==='Cinemeta'?50:20;
 more=paged&&(added>0||append&&notices.size>0);
 byId('more').hidden=!more;
 active={items,provider:[...new Set(specs.map(a=>a[0]))].join(' + '),warning:[...notices].join(' · '),time:Date.now()};
 render();
}
function selectSection(cat){
 page=cat;type=cat==='pelis'?'movie':cat==='series'?'series':'all';
 const input=document.getElementById('searchInput');
 host.hidden=false;
 query=input.value.trim();search.value=cat==='watchlist'?query:'';
 input.placeholder=cat==='watchlist'?'Buscar en pendientes…':'Buscar en Stremio…';
 byId('section').textContent=titles[cat];
 byId('hint').textContent=hints[cat];
 const split=cat==='pelis'||cat==='series';
 byId('types').hidden=split;
 source.hidden=!split&&cat!=='colecciones';
 source.replaceChildren();
 if(split||cat==='colecciones'){
  catalogs(split?type:'movie').forEach(([p,label],i)=>{
   if(!split&&i<12)return;
   source.add(new Option(label+' · '+p,String(i)));
  });
  if(split){
   for(const [k,v] of Object.entries(genres))source.add(new Option(v+' · Género','genre-'+k));
   source.value='1';
  }else for(const [k,v] of Object.entries(topics))source.add(new Option(v+' · Tema','topic-'+k));
 }
 for(const k of ['movie','series','all'])byId(k).setAttribute('aria-pressed',String(k===type));
 updatePending();load();
}
async function load(force=false){
 if(host)return loadSection(force);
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
 const input=document.getElementById('searchInput');
 const nav=document.querySelectorAll('button[data-category]');
 let timer;
 function change(cat){
  clearTimeout(timer);
  currentCategory=cat;
  input.value='';
  for(const n of nav)n.classList.toggle('active',n.dataset.category===cat);
  selectSection(cat);
 }
 for(const n of nav)n.onclick=()=>change(n.dataset.category);
 window.openPalantirSection=cat=>{change(cat);syncAccount()};
 input.oninput=()=>{
  clearTimeout(timer);
  timer=setTimeout(()=>{
   if(page==='watchlist'){search.value=input.value;render();return}
   query=input.value.trim();
   byId('section').textContent=query?'Resultados de Stremio':titles[page];
   byId('hint').textContent=query?'Búsqueda en todo el catálogo. Borra el texto para volver a la lista.':hints[page];
   load();
  },350);
 };
 source.onchange=()=>{
  clearTimeout(timer);input.value='';query='';
  byId('section').textContent=titles[page];byId('hint').textContent=hints[page];
  if(page==='colecciones'){
   type=source.value.startsWith('topic-')?'movie':'all';
   byId('types').hidden=type==='movie';
   for(const k of ['all','movie','series'])byId(k).setAttribute('aria-pressed',String(k===type));
  }
  load();
 };
 for(const k of ['all','movie','series'])byId(k).onclick=()=>{
  type=k;
  for(const name of ['all','movie','series'])byId(name).setAttribute('aria-pressed',String(k===name));
  render();
 };
 byId('more').onclick=()=>loadSection(false,true);
}
})();
