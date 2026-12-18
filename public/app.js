{
const $=q=>document.querySelector(q),esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const MAX=6000,C={};
for(const g of DOC){
  let sec='',k=0;const total={};
  for(const [id,lab,text,note] of g.c){if(lab)sec=lab;total[sec]=(total[sec]||0)+1;C[id]={id,text,note,g,sec,lab,n:0,avg:average(text,[]),sig:''}}
  sec=null;
  for(const [id] of g.c){const c=C[id];if(c.sec!==sec){sec=c.sec;k=0}k++;c.name=g.name+(c.sec?', '+c.sec:'')+(total[c.sec]>1?`, part ${k} of ${total[c.sec]}`:'')}
}
const ALL=Object.values(C);
let ballots={},me=null,owner=false,ready=false,canWrite=true; // ballots: {person:{clause:{t,at}}}
let cur='prep1',editing=false,busy=false,msg='',view='map';

// marked-up HTML for one averaged result
function markup(r){
  let h='',prev='';
  const put=(ts,tag,cls)=>{
    if(!ts.length)return;
    let body='',lead='';
    ts.forEach((t,i)=>{const g=gap(prev+body,t);if(i)body+=g;else lead=g;body+=t.s});
    h+=esc(lead)+(tag?`<${tag}${cls||''}>${esc(body)}</${tag}>`:esc(body));prev+=lead+body;
  };
  for(const p of r.parts){
    if(p.spot&&p.spot.changed){put(p.old,'del');put(p.out,'ins',p.spot.mean!==undefined?` class="mean" title="Mean: ${+p.spot.mean.toFixed(2)}"`:'')}
    else put(p.out);
  }
  return h;
}
const mine=id=>me&&ballots[me]&&ballots[me][id];
const subsOf=id=>Object.entries(ballots).filter(([,b])=>b[id]).map(([who,b])=>({who,...b[id]})).sort((a,b)=>a.at-b.at||(a.who<b.who?-1:1));
const changed=c=>c.avg.spots.some(s=>s.changed);
const count=n=>n?n.toLocaleString()+(n===1?' version':' versions'):'no versions yet';
const html=c=>markup(c.avg)||'<em>Blank. Write the next amendment.</em>';

// ---- Painting ----
function tiles(){
  const most=Math.max(1,...ALL.map(c=>c.n)),q=$('#find').value.trim().toLowerCase();
  for(const c of ALL){
    const hit=!q||(c.name+' '+c.note+' '+c.text+' '+c.avg.text).toLowerCase().includes(q);
    c.k.style.setProperty('--h',c.n?30+70*c.n/most+'%':'0%');
    c.k.textContent=c.n||'';c.k.classList.toggle('dim',!hit);
    c.k.setAttribute('aria-pressed',c.id===cur);c.k.setAttribute('aria-label',c.name+'. '+c.note+' '+count(c.n));
    c.p.hidden=!hit;c.p.classList.toggle('on',c.id===cur);
    c.hit=hit;
  }
  for(const c of ALL)if(c.h3)c.h3.hidden=!ALL.some(x=>x.g===c.g&&x.sec===c.sec&&x.hit);
  for(const g of DOC)g.h2.hidden=!g.c.some(([id])=>C[id].hit);
  caption();
}
function caption(){
  const hits=ALL.filter(x=>x.hit).length;
  $('#cap').textContent=$('#find').value.trim()?(hits?`${hits} of ${ALL.length} clauses match`:'No clause matches that search'):'Redder tiles have more versions.';
}
function tip(c){ // the summary that follows the tile under the pointer or keyboard focus
  const t=$('#tip');t.hidden=!c;if(!c)return;
  t.innerHTML=`<b>${esc(c.name)}</b>${esc(c.note)}`;
  const k=c.k.getBoundingClientRect(),w=t.offsetWidth,h=t.offsetHeight;
  t.style.left=Math.max(12,Math.min(innerWidth-w-12,k.left+k.width/2-w/2))+'px';
  t.style.top=(k.top-h-10>8?k.top-h-10:k.bottom+10)+'px';
}
function panel(){
  const c=C[cur],s=subsOf(cur);
  $('#name').textContent=c.name;$('#sum').textContent=c.note;
  $('#read').hidden=editing;$('#edit').hidden=!editing;
  if(editing){
    const t=$('#draft').value;
    $('#pv').innerHTML=markup(average(c.text,[...s.filter(x=>x.who!==me).map(x=>x.t),t]))||'<em>Nothing. This clause would be struck out.</em>';
    $('#send').disabled=busy||!canWrite||!ready||!!(mine(cur)&&mine(cur).t===t.trim())||(!c.text&&!t.trim());
  }else $('#avg').innerHTML=html(c);
  $('#rew').textContent=mine(cur)?'Edit my version':c.text?'Rewrite this':'Write it';$('#rew').disabled=!canWrite;
  $('#drop').hidden=!mine(cur);$('#drop').disabled=busy;
  $('#msg').textContent=!canWrite?'Turn on cookies for this site to submit a version.':msg;
  $('#det').hidden=!s.length;$('#det summary').textContent=s.length===1?'See the 1 version':`See all ${s.length.toLocaleString()} versions`;
  $('#vers').innerHTML=(s.length>1?c.avg.spots.map(p=>`<div class="sp">${p.votes.slice(0,6).map(v=>`<div class="v${p.mean===undefined&&v.text===p.out?' win':''}" style="--p:${100*v.n/p.total}%"><span>${v.text?esc(v.text):'(nothing here)'}${v.orig?' <small>original</small>':''}</span><span>${v.n}</span><u></u></div>`).join('')}${p.votes.length>6?`<p>and ${p.votes.length-6} more</p>`:''}${p.mean!==undefined?`<p>The mean is ${+p.mean.toFixed(2)}, so it reads <b>${esc(p.out)}</b>.</p>`:''}</div>`).join(''):'')
   +s.slice(-60).reverse().map((x,i)=>`<div class="sub txt"><b><span>${x.who===me?'Yours':'Version '+(s.length-i)}</span>${owner&&x.who!==me?`<span><button data-rm="${esc(x.who)}">Remove</button> <button data-ban="${esc(x.who)}">Remove all by this person</button></span>`:''}</b>${markup(average(c.text,[x.t]))||'<em>Strike this clause.</em>'}</div>`).join('');
}
function board(){
  const t=ALL.filter(c=>c.n).sort((a,b)=>b.n-a.n).slice(0,6),most=t[0]?t[0].n:1;
  $('#board').innerHTML=t.map(c=>`<button data-id="${c.id}"><span>${esc(c.name)}</span><b>${c.n}</b><u style="--p:${100*c.n/most}%"></u></button>`).join('')||`<p>${ready?'Nothing yet. Be the first.':'Loading…'}</p>`;
  const people=Object.values(ballots).filter(b=>Object.keys(b).length).length,ch=ALL.filter(changed).length;
  $('#stats').innerHTML=ready?`<b>${people.toLocaleString()}</b> ${people===1?'person':'people'}, <b>${ch}</b> of ${ALL.length} clauses changed`:'Loading…';
}
// recompute only the clauses whose versions changed
function refresh(){
  for(const c of ALL){
    const s=subsOf(c.id),sig=JSON.stringify(s.map(x=>[x.who,x.t]));
    if(sig!==c.sig){c.sig=sig;c.n=s.length;c.avg=average(c.text,s.map(x=>x.t));c.p.innerHTML=html(c)}
  }
  tiles();panel();board();
}
function choose(id,jump){
  if(id!==cur){cur=id;editing=false;msg='';$('#det').open=false;$('#avg').scrollTop=0}
  tiles();panel();
  if(jump&&innerWidth<=860)$('#side').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth'});
}
function edit(text,focus=true){editing=true;msg='';$('#draft').value=text;panel();if(focus)$('#draft').focus()}
function setView(v){view=v;document.querySelectorAll('[data-v]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.v===v));$('#map').hidden=$('#cap').hidden=v!=='map';$('#text').hidden=v!=='text'}

// ---- Saving through the server ----
async function api(method,path,body){
  const r=await fetch('/api/'+path,{method,headers:{'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
  const d=await r.json().catch(()=>({}));
  if(!r.ok)throw Object.assign(new Error(d.error||'failed'),{said:d.error});
  return d;
}
function apply({who,id,t,at}){ // one change, from us or from the live feed
  const e={...ballots[who]};
  if(id==='*')for(const k in e)delete e[k];else if(t===null)delete e[id];else e[id]={t,at};
  ballots={...ballots,[who]:e};
}
async function save(who,id,text){
  if(id==='*'||who!==me)apply(await api('DELETE',`versions/${who}/${id}`));
  else apply(text===null?await api('DELETE','mine/'+id):await api('PUT','mine/'+id,{text}));
}
async function act(who,text,done,id=cur){
  if(busy)return;busy=true;msg='Saving…';panel();
  try{await save(who,id,text);msg=done;if(who===me)editing=false}
  catch(x){
    msg=x.said||'That didn’t save. Try again in a moment.';
  }
  busy=false;refresh();
}

// ---- Build the map and the full text once ----
const row=(label,ids)=>`<div class="r"><span>${label}</span><div>${ids.map(id=>`<button class="k" data-id="${id}" style="--w:${Math.round(Math.sqrt(C[id].text.length||90))}"></button>`).join('')}</div></div>`;
const G=id=>DOC.find(g=>g.id===id),rom=g=>g.name.split(' ')[1];
const rows=g=>{const m=new Map();for(const [id] of g.c){const s=C[id].sec;m.set(s,[...(m.get(s)||[]),id])}return [...m].map(([s,ids])=>row(s?'§'+s.split(' ')[1]:'',ids)).join('')};
const one=g=>row(g.name==='Preamble'?'':rom(g),g.c.map(x=>x[0]));
const head=g=>`<h2>${g.name} <span>${g.about}</span></h2>`;
$('#map').innerHTML=`<div>${head(G('pre'))}${one(G('pre'))}${head(G('a1'))}${rows(G('a1'))}</div><div>${['a2','a3','a4'].map(i=>`${head(G(i))}${rows(G(i))}`).join('')}<h2>Articles V to VII <span>Amending and ratifying</span></h2>${['a5','a6','a7'].map(i=>one(G(i))).join('')}</div><div id="am"><h2>Amendments <span>Changes since, starting with the Bill of Rights (I to X)</span></h2><div>${DOC.filter(g=>/^am/.test(g.id)).map(one).join('')}</div></div>`;
for(const b of document.querySelectorAll('.k'))C[b.dataset.id].k=b;
for(const g of DOC){
  g.h2=document.createElement('h2');g.h2.textContent=g.name;$('#text').append(g.h2);
  for(const [id,lab] of g.c){
    const c=C[id];if(lab){c.h3=document.createElement('h3');c.h3.textContent=lab;$('#text').append(c.h3)}
    c.p=document.createElement('p');c.p.dataset.id=id;c.p.tabIndex=0;c.p.setAttribute('role','button');c.p.innerHTML=html(c);$('#text').append(c.p);
  }
}

// ---- Events ----
const pick=e=>e.target.closest('[data-id]');
for(const s of ['#map','#text','#board'])$(s).addEventListener('click',e=>{const b=pick(e);if(b&&!String(getSelection()))choose(b.dataset.id,true)});
$('#text').addEventListener('keydown',e=>{const b=pick(e);if(b&&(e.key==='Enter'||e.key===' ')){e.preventDefault();choose(b.dataset.id,true)}});
$('#map').addEventListener('pointerover',e=>{if(e.pointerType==='touch')return;const b=pick(e);tip(b&&C[b.dataset.id])});
$('#map').addEventListener('focusin',e=>{const b=pick(e);if(b&&b.matches(':focus-visible'))tip(C[b.dataset.id])});
for(const t of ['pointerleave','focusout'])$('#map').addEventListener(t,()=>tip());
addEventListener('scroll',()=>tip(),{passive:true});addEventListener('keydown',e=>{if(e.key==='Escape')tip()});
$('#find').oninput=tiles;
document.querySelectorAll('[data-v]').forEach(b=>b.onclick=()=>setView(b.dataset.v));
$('#rand').onclick=()=>{const o=ALL.filter(c=>c.id!==cur&&c.hit);if(o.length)choose(o[Math.floor(Math.random()*o.length)].id,true)};
$('#rew').onclick=()=>edit(mine(cur)?mine(cur).t:C[cur].avg.text);
$('#cancel').onclick=()=>{editing=false;msg='';panel()};
$('#orig').onclick=()=>edit(C[cur].text);
$('#send').onclick=()=>act(me,$('#draft').value.trim(),'You’re in the average.');
$('#drop').onclick=()=>act(me,null,'Withdrawn.');
$('#vers').onclick=e=>{const b=e.target.closest('[data-rm]');if(b)act(b.dataset.rm,null,'Removed that version.');const n=e.target.closest('[data-ban]');if(n)act(n.dataset.ban,null,'Removed everything by that person.','*')};
let timer;$('#draft').oninput=()=>{msg='';clearTimeout(timer);timer=setTimeout(panel,120)};
const how=$('#how');$('#howb').onclick=()=>how.showModal();$('#howx').onclick=()=>how.close();how.onclick=e=>{if(e.target===how)how.close()};

// ---- The worked example in How it works ----
const LB='The Senate of the United States shall be composed of two Senators from each State, for six Years; and each Senator shall have one Vote.';
const L=[1,2,3].map(i=>$('#lab'+i));
[LB.replace('two S','four S').replace('six','four'),LB.replace(', for six',', chosen by lottery, for two'),LB.replace(', for six',', chosen by lottery, for six')].forEach((t,i)=>{L[i].value=t});
const lab=()=>{$('#labout').innerHTML=markup(average(LB,L.map(x=>x.value.slice(0,2000))))||'<em>Nothing survives.</em>'};
L.forEach(x=>x.oninput=lab);lab();

// ---- Load everyone's versions, then follow changes live ----
const note=t=>{$('#note').hidden=!t;$('#note').textContent=t||''};
let loading=null,queue=[];
async function load(){
  if(loading)return loading;
  queue=[];
  loading=(async()=>{
    const s=await api('GET','state');
    ballots=s.versions;me=s.me;owner=s.owner;canWrite=navigator.cookieEnabled;ready=true;
    queue.forEach(apply);refresh();
    note(s.saved?'':'Test mode: no database is connected, so versions disappear when the server restarts.');
  })();
  try{await loading}finally{loading=null}
}
function connect(){
  const slow=setTimeout(()=>{if(!ready)note('Waking the server up. This can take about a minute.')},4000);
  const go=()=>load().then(()=>clearTimeout(slow)).catch(()=>{if(!ready)setTimeout(go,4000)});
  let ev;
  const listen=()=>{
    ev=new EventSource('/api/events');
    ev.onopen=async()=>{try{await loading}catch{}go()}; // catch anything missed while not listening
    ev.onmessage=e=>{const c=JSON.parse(e.data);if(loading)queue.push(c);apply(c);refresh()};
    ev.onerror=()=>{if(ev.readyState===2)setTimeout(listen,5000)}; // the browser gave up, so try again
  };
  go().then(listen);
}
setView('map');refresh();connect();
}
