{
const $=q=>document.querySelector(q),esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const MAX=6000,C={};
for(const g of DOC){
  let sec='',k=0;const total={};
  for(const [id,lab,text,note] of g.c){if(lab)sec=lab;total[sec]=(total[sec]||0)+1;C[id]={id,text,note,g,sec,lab,n:0,top:{k:'original',t:text},sig:''}}
  sec=null;
  for(const [id] of g.c){const c=C[id];if(c.sec!==sec){sec=c.sec;k=0}k++;c.name=g.name+(c.sec?', '+c.sec:'')+(total[c.sec]>1?`, part ${k} of ${total[c.sec]}`:'')}
}
const ALL=Object.values(C);
// versions: {clause:{person:{t,at,k}}}, wins: {clause:{"winner>loser":count}}, you: {price,credit,need}
let versions={},wins={},duels=0,you={price:5,credit:0,need:0},me=null,owner=false,ready=false,canWrite=true;
let cur='prep1',editing=false,busy=false,msg='',view='map';

// text b, with what changed from text a marked
function markup(a,b){
  const A=words(a),B=words(b);let h='',p=0;
  const put=(ts,tag)=>{if(!ts.length)return;const sp=h?ts[0].sp||(tag||h.endsWith('>')?' ':''):'',t=esc(join(ts));h+=(/^[\p{L}\p{N}“(]/u.test(ts[0].s)||tag?sp:ts[0].sp)+(tag?`<${tag}>${t}</${tag}>`:t)};
  for(const x of diff(A,B)){put(B.slice(p,x.c));put(A.slice(x.a,x.b),'del');put(B.slice(x.c,x.d),'ins');p=x.d}
  put(B.slice(p));return h;
}
const mine=id=>me&&versions[id]&&versions[id][me];
const listOf=id=>Object.entries(versions[id]||{}).map(([who,v])=>({who,...v}));
const changed=c=>c.top.k!=='original';
const none=c=>c.text?'<em>Strike this clause.</em>':'<em>Blank. Write the next amendment.</em>';
const count=n=>n?n.toLocaleString()+(n===1?' version':' versions'):'no versions yet';
const html=c=>markup(c.text,c.top.t)||none(c);

// ---- Painting ----
function tiles(){
  const most=Math.max(1,...ALL.map(c=>c.n)),q=$('#find').value.trim().toLowerCase();
  for(const c of ALL){
    const hit=!q||(c.name+' '+c.note+' '+c.text+' '+c.top.t).toLowerCase().includes(q);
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
const isStarter=who=>who.startsWith('5eed0000000000'); // AI-written versions the site opened with
function panel(){
  const c=C[cur],n=c.n,m=mine(cur);
  $('#name').textContent=c.name;$('#sum').textContent=c.note;
  $('#read').hidden=editing;$('#edit').hidden=!editing;
  if(editing){
    const t=$('#draft').value.trim();
    $('#pv').innerHTML=markup(c.text,t)||none(c);
    $('#send').textContent=busy?'Saving…':you.need?`Play ${plural(you.need,'duel')} to submit`:'Submit';
    $('#send').disabled=busy||!canWrite||!ready||t===c.text||!!(m&&m.t===t);
  }else $('#avg').innerHTML=html(c);
  $('#rew').textContent=m?'Edit my version':c.text?'Rewrite this':'Write it';$('#rew').disabled=!canWrite;
  $('#drop').hidden=!m;$('#drop').disabled=busy;
  $('#msg').textContent=!canWrite?'Turn on cookies for this site to submit a version.':msg;
  $('#det').hidden=!n;
  if(!n){$('#vers').innerHTML='';return}
  const r=rank(c.text,listOf(cur),wins[cur]);
  $('#det summary').textContent=`See all ${r.length} versions`;
  $('#vers').innerHTML=r.slice(0,60).map((v,i)=>{
    const own=v.who.includes(me),starter=v.who.length>0&&v.who.every(isStarter),d=v.w+v.l,tags=[i?'':'In the text now',v.k==='original'?'Original':'',starter?'Starter':'',own?'Yours':''].filter(Boolean).join(', ')||'#'+(i+1);
    const score=d?`${plural(v.w,'win')}, ${plural(v.l,'loss')}`:'No duels yet';
    const tools=owner&&v.who.length&&!own?`<span><button data-rm="${esc(v.who.join())}">Remove</button>${v.who.length===1&&!starter?` <button data-ban="${esc(v.who[0])}">Remove all by this person</button>`:''}</span>`:'';
    return `<div class="sub txt${i?'':' win'}"><b><span>${tags}</span><span>${score}</span>${tools}</b>${v.k==='original'?esc(v.t)||none(c):markup(c.text,v.t)||none(c)}</div>`;
  }).join('');
}
const plural=(n,w)=>n.toLocaleString()+' '+w+(n===1?'':w.endsWith('s')?'es':'s');
function board(){
  const t=ALL.filter(c=>c.n).sort((a,b)=>b.n-a.n).slice(0,6),most=t[0]?t[0].n:1;
  $('#board').innerHTML=t.map(c=>`<button data-id="${c.id}"><span>${esc(c.name)}</span><b>${c.n}</b><u style="--p:${100*c.n/most}%"></u></button>`).join('')||`<p>${ready?'Nothing yet. Be the first.':'Loading…'}</p>`;
  const ch=ALL.filter(changed).length;
  $('#stats').innerHTML=ready?`<b>${duels.toLocaleString()}</b> ${duels===1?'duel':'duels'}, <b>${ch}</b> of ${ALL.length} clauses changed`:'Loading…';
}
// recompute only the clauses whose versions or duels changed
function refresh(){
  for(const c of ALL){
    const sig=JSON.stringify([versions[c.id],wins[c.id]]);
    if(sig!==c.sig){c.sig=sig;const l=listOf(c.id);c.n=l.length;c.top=rank(c.text,l,wins[c.id])[0];c.p.innerHTML=html(c)}
  }
  tiles();panel();board();
}
function choose(id,jump){
  if(id!==cur){cur=id;editing=false;msg='';$('#det').open=false;$('#avg').scrollTop=0}
  tiles();panel();
  if(jump&&innerWidth<=860)$('#side').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth'});
}
function edit(text,focus=true){editing=true;msg='';$('#draft').value=text;panel();if(focus)$('#draft').focus();api('GET','you').then(y=>{you=y;panel()}).catch(()=>{})}
function setView(v){view=v;document.querySelectorAll('[data-v]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.v===v));$('#map').hidden=$('#cap').hidden=v!=='map';$('#text').hidden=v!=='text'}

// ---- Saving through the server ----
async function api(method,path,body){
  const r=await fetch('/api/'+path,{method,headers:{'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
  const d=await r.json().catch(()=>({}));
  if(!r.ok)throw Object.assign(new Error(d.error||'failed'),{said:d.error,you:d.you});
  return d;
}
let base=0,seen=new Set(); // changes already counted, so one that arrives twice is ignored
function apply(x){
  if(!x||x.seq<=base||seen.has(x.seq))return;
  seen.add(x.seq);
  if(x.reload){load();return}
  if(x.win){const t=wins[x.id]={...wins[x.id]},k=x.win+'>'+x.lose;t[k]=(t[k]||0)+1;duels++;return}
  const v=versions[x.id]={...versions[x.id]};
  if(x.t===null)delete v[x.who];else v[x.who]={t:x.t,at:x.at,k:x.k};
}
async function act(work,done){
  if(busy)return;busy=true;msg='';panel();
  try{await work();msg=done}catch(x){msg=x.said||'That didn’t save. Try again in a moment.';if(x.you)you=x.you}
  busy=false;refresh();
}
const submit=async()=>{const id=cur,t=$('#draft').value.trim();await act(async()=>{const d=await api('PUT','mine/'+id,{text:t});apply(d.change);you=d.you;editing=false},'Submitted. It’s in the duels now.');if(editing&&you.need)play()}; // new versions can arrive while you write
const withdraw=()=>{const id=cur;return act(async()=>{const d=await api('DELETE','mine/'+id);apply(d.change);you=d.you},'Withdrawn.')};

// ---- Duels ----
let duel=null,full=false,waiting=false;
const D=$('#duel');
// one side of a duel: words that differ are marked, long shared stretches are shortened
function side(mineT,otherT){
  if(!mineT)return{h:C[duel.id].text?'<em>Remove this clause entirely.</em>':'<em>Add nothing.</em>',cut:false};
  const A=words(mineT),B=words(otherT),hs=diff(A,B);let h='',p=0,cut=false;
  // marks only help when the two are versions of the same sentence
  const gone=hs.reduce((n,x)=>n+x.b-x.a,0),added=hs.reduce((n,x)=>n+x.d-x.c,0);
  if(!otherT||gone>A.length*.6||added>B.length*.6)return{h:esc(mineT),cut:false};
  const same=(ts,first,last)=>{
    const keep=12;
    if(!full&&ts.length>keep*2+8){cut=true;const a=first?[]:ts.slice(0,keep),b=last?[]:ts.slice(-keep);h+=(a.length?(h?a[0].sp:'')+esc(join(a)):'')+' … '+esc(join(b))}
    else if(ts.length)h+=(h?ts[0].sp:'')+esc(join(ts));
  };
  hs.forEach((x,i)=>{same(A.slice(p,x.a),i===0,false);if(x.b>x.a)h+=(h?A[x.a].sp:'')+`<mark>${esc(join(A.slice(x.a,x.b)))}</mark>`;p=x.b});
  same(A.slice(p),false,true);
  return{h,cut};
}
function drawDuel(note=''){
  const got=Math.min(you.credit,you.price),c=duel&&C[duel.id];
  $('#dots').innerHTML=Array.from({length:you.price},(_,i)=>`<i class="${i<got?'on':''}"></i>`).join('')+`<span>${you.need?`${plural(you.need,'more duel')} to earn an edit`:'You can submit an edit'}</span>`;
  $('#duelh').textContent=!duel?'No duels left for now':c.text?'Which version would you rather have?':duel.a&&duel.b?'Which would you add to the Constitution?':'Would you add this to the Constitution?';
  $('#dname').innerHTML=duel?(c.text?`<b>Original rule: ${esc(c.note)}</b> ${esc(c.name)}`:`<b>${duel.a&&duel.b?'Two ideas':'An idea'} for a brand new amendment.</b>`):'Rewrite a clause to start the next one, or come back when others have.';
  $('#cards').hidden=$('#skip').hidden=!duel;$('#full').hidden=true;
  if(duel){
    const a=side(duel.a,duel.b),b=side(duel.b,duel.a);
    $('#ca').innerHTML=a.h;$('#cb').innerHTML=b.h;
    $('#full').hidden=!(a.cut||b.cut||full);$('#full').textContent=full?'Show less':'Show full text';
    for(const k of ['ca','cb']){$('#'+k).classList.remove('picked');$('#'+k).disabled=waiting}
  }
  $('#back').hidden=!(editing&&!you.need);$('#dmsg').textContent=note;
}
function setDuel(d){you={price:d.price,credit:d.credit,need:d.need};duel=d.duel;full=false}
async function play(){
  duel=null;D.showModal();$('#duelh').textContent='Finding a duel…';$('#dname').textContent='';$('#cards').hidden=$('#skip').hidden=$('#full').hidden=$('#back').hidden=true;
  try{setDuel(await api('GET','duel'));drawDuel()}catch(x){$('#duelh').textContent='Couldn’t load a duel';$('#dname').textContent=x.said||'Try again in a moment.'}
}
async function vote(which){
  if(!duel||waiting)return;waiting=true;
  for(const k of ['ca','cb'])$('#'+k).disabled=true;
  if(which!=='skip')$(which==='a'?'#ca':'#cb').classList.add('picked');
  let note='';
  try{const d=await api('POST','duel',{n:duel.n,pick:which});apply(d.change);await new Promise(r=>setTimeout(r,which==='skip'?0:250));setDuel(d)}
  catch(x){note=x.said||'That didn’t save. Try again.'}
  waiting=true;drawDuel(note);refresh();
  setTimeout(()=>{waiting=false;for(const k of ['ca','cb'])$('#'+k).disabled=false},450); // a moment to look before the next tap counts
}
$('#play').onclick=play;$('#duelx').onclick=$('#back').onclick=()=>D.close();
D.onclick=e=>{if(e.target===D)D.close()};
$('#ca').onclick=()=>vote('a');$('#cb').onclick=()=>vote('b');$('#skip').onclick=()=>vote('skip');
$('#full').onclick=()=>{full=!full;drawDuel()};
D.addEventListener('keydown',e=>{if(e.key==='ArrowLeft')vote('a');if(e.key==='ArrowRight')vote('b')});
D.addEventListener('close',panel);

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
$('#rew').onclick=()=>edit(mine(cur)?mine(cur).t:C[cur].top.t);
$('#cancel').onclick=()=>{editing=false;msg='';panel()};
$('#orig').onclick=()=>edit(C[cur].text);
$('#send').onclick=()=>you.need?play():submit();
$('#drop').onclick=withdraw;
$('#vers').onclick=e=>{
  const b=e.target.closest('button');if(!b)return;const id=cur;
  if(b.dataset.rm)act(async()=>{for(const w of b.dataset.rm.split(','))apply((await api('DELETE',`versions/${w}/${id}`)).change)},'Removed that version.');
  if(b.dataset.ban)act(async()=>apply((await api('DELETE',`versions/${b.dataset.ban}/*`)).change),'Removed everything by that person.');
};
let timer;$('#draft').oninput=()=>{msg='';clearTimeout(timer);timer=setTimeout(panel,120)};
const how=$('#how');$('#howb').onclick=()=>how.showModal();$('#howx').onclick=()=>how.close();how.onclick=e=>{if(e.target===how)how.close()};

// ---- Load everyone's versions, then follow changes live ----
const note=t=>{$('#note').hidden=!t;$('#note').textContent=t||''};
let loading=null,queue=[];
async function load(){
  if(loading)return loading;
  queue=[];
  loading=(async()=>{
    const s=await api('GET','state');
    versions=s.versions;wins=s.wins;duels=s.duels;you=s.you;base=s.seq;seen=new Set();me=s.me;owner=s.owner;canWrite=navigator.cookieEnabled;ready=true;
    queue.forEach(apply);refresh();
    note(s.saved?'':'Test mode: no database is connected, so everything resets when the server restarts.');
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
