// The People's Constitution: serves the page, stores versions and duels in Postgres, streams changes live.
const http=require('http'),fs=require('fs'),path=require('path'),zlib=require('zlib'),crypto=require('crypto');
const DOC=require('./public/constitution.js'),{rank}=require('./public/rank.js'),SEEDS=process.env.NO_SEEDS?[]:require('./seeds.js');

const {PORT=3000,DATABASE_URL,ADMIN_KEY,RENDER}=process.env;
const CLAUSES=new Map(DOC.flatMap(g=>g.c.map(c=>[c[0],c[2]])));
const MAX_TEXT=6000,MAX_VERSIONS=20000,MAX_DUELS=200000,PRICE=5,YEAR=31536000; // PRICE: duels per edit
const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
const adminToken=ADMIN_KEY?crypto.createHmac('sha256',ADMIN_KEY).update('admin').digest('hex'):null;
const same=(a,b)=>crypto.timingSafeEqual(Buffer.from(hash(a)),Buffer.from(hash(b)));
// A version is known by its text, so changing the text starts a fresh record.
const keyOf=(id,t)=>t===CLAUSES.get(id)?'original':hash(t).slice(0,12);
const pairOf=(id,a,b)=>id+'|'+(a<b?a+'|'+b:b+'|'+a);

// ---- Storage: memory is the working copy, Postgres keeps it ----
const versions={},wins={},seen=new Map(),credit=new Map(); // versions: {clause:{person:{t,at,k}}}, wins: {clause:{"w>l":n}}
let versionRows=0,duelRows=0,pool=null,stateText=null,seq=0;
const seenBy=who=>{if(!seen.has(who))seen.set(who,new Set());return seen.get(who)};
function countDuel(who,id,win,lose,n=1){
  const t=wins[id]??={},k=win+'>'+lose;t[k]=(t[k]||0)+n;if(!t[k])delete t[k];
  duelRows+=n;if(n>0)seenBy(who).add(pairOf(id,win,lose));
}
const remember=r=>{if(CLAUSES.has(r.clause)){(versions[r.clause]??={})[r.person]={t:r.body,at:Number(r.at),k:keyOf(r.clause,r.body)};versionRows++}};
// Starter versions belong to made-up people whose ids all begin with the same mark, which the page shows as "Starter".
const seedRows=()=>SEEDS.map(([clause,body],i)=>({person:'5eed'+String(i+1).padStart(20,'0'),clause,body,at:i+1}));
async function seed(){ // once only: the "seeds-1" row says it has been done, so removed starters stay removed
  const rows=seedRows();if(!rows.length)return;
  const r=await pool.query(`WITH mark AS (INSERT INTO people VALUES('seeds-1',0) ON CONFLICT DO NOTHING RETURNING 1)
    INSERT INTO versions SELECT p,c,b,a FROM unnest($1::text[],$2::text[],$3::text[],$4::bigint[]) AS s(p,c,b,a) WHERE EXISTS(SELECT 1 FROM mark) ON CONFLICT DO NOTHING`,
    [rows.map(r=>r.person),rows.map(r=>r.clause),rows.map(r=>r.body),rows.map(r=>r.at)]);
  if(r.rowCount)console.log(`Added ${r.rowCount} starter versions.`);
}
async function openDb(){
  if(!DATABASE_URL){console.warn('No DATABASE_URL: everything is kept in memory only.');seedRows().forEach(remember);return}
  const {Pool}=require('pg');pool=new Pool({connectionString:DATABASE_URL,max:5});
  pool.on('error',e=>console.error('Database connection lost:',e.message));
  for(let i=1;;i++){
    try{
      await pool.query('CREATE TABLE IF NOT EXISTS versions(person text NOT NULL,clause text NOT NULL,body text NOT NULL,at bigint NOT NULL,PRIMARY KEY(person,clause))');
      await pool.query('CREATE TABLE IF NOT EXISTS duels(person text NOT NULL,pair text NOT NULL,clause text NOT NULL,win text NOT NULL,lose text NOT NULL,at bigint NOT NULL,PRIMARY KEY(person,pair))');
      await pool.query('CREATE TABLE IF NOT EXISTS people(person text PRIMARY KEY,credit int NOT NULL)');
      await seed();
      const v=await pool.query('SELECT person,clause,body,at FROM versions'),d=await pool.query('SELECT person,clause,win,lose FROM duels'),p=await pool.query('SELECT person,credit FROM people');
      v.rows.forEach(remember);
      for(const r of d.rows)countDuel(r.person,r.clause,r.win,r.lose);
      for(const r of p.rows)credit.set(r.person,r.credit);
      console.log(`Loaded ${versionRows} versions and ${duelRows} duels.`);return;
    }catch(e){
      if(i===10)throw e;
      console.warn(`Database not ready (${e.message}), retrying.`);await new Promise(r=>setTimeout(r,3000));
    }
  }
}
const sql=(q,a)=>pool?pool.query(q,a):null;

// ---- Duels ----
const list=id=>Object.entries(versions[id]||{}).map(([who,v])=>({who,...v}));
const ranked=new Map();const contenders=id=>{if(!ranked.has(id))ranked.set(id,rank(CLAUSES.get(id),list(id),wins[id]));return ranked.get(id)};
// What this person could still be asked about: versions that aren't theirs
const options=(me,id)=>contenders(id).filter(c=>!c.who.includes(me));
function left(me){ // unseen pairs, counted only up to the price
  let n=0;const s=seen.get(me);
  for(const id in versions){
    const o=options(me,id);
    for(let i=0;i<o.length;i++)for(let j=i+1;j<o.length;j++)if(!s||!s.has(pairOf(id,o[i].k,o[j].k)))if(++n>=PRICE)return n;
  }
  return n;
}
const offers=new Map(),skips=new Map();
function offer(me){
  const now=offers.get(me);
  if(now&&[now.a,now.b].every(k=>options(me,now.id).some(c=>c.k===k))&&!seen.get(me)?.has(pairOf(now.id,now.a,now.b)))return now;
  offers.delete(me);
  const s=seen.get(me),sk=skips.get(me);
  // Prefer clauses with more to settle, then versions that are strong or barely tested.
  // Someone's first few duels are short edits of real clauses. Proposals for a blank clause have nothing in common, so they come later.
  const fresh=(s?.size||0)<3;
  const weight=id=>{const t=CLAUSES.get(id);return Math.random()*Math.sqrt(contenders(id).length)*(t?1:.5)*(fresh&&t.length<=350?3:1)-(fresh&&!t?1000:0)};
  const ids=Object.keys(versions).map(id=>[id,weight(id)]).sort((a,b)=>b[1]-a[1]).map(x=>x[0]);
  for(const again of [false,true])for(const id of ids){
    const o=options(me,id).map(c=>[c.k,Math.log(c.s)+1.5/Math.sqrt(c.w+c.l+1)+Math.random()*.3]).sort((a,b)=>b[1]-a[1]);
    let best=null;
    for(let i=0;i<o.length;i++)for(let j=i+1;j<o.length;j++){
      if(best&&o[i][1]+o[j][1]<=best.v)break;
      const p=pairOf(id,o[i][0],o[j][0]);
      if(s?.has(p)||(!again&&sk?.has(p)))continue;
      best={v:o[i][1]+o[j][1],a:o[i][0],b:o[j][0]};break;
    }
    if(best){
      const flip=Math.random()<.5,x={n:crypto.randomBytes(6).toString('hex'),id,a:flip?best.b:best.a,b:flip?best.a:best.b,at:Date.now()};
      if(offers.size>5000)offers.delete(offers.keys().next().value);
      offers.set(me,x);return x;
    }
  }
  return null;
}
function mine(me){ // what the page needs to know about this person
  const l=left(me),c=credit.get(me)||0;
  return {price:PRICE,credit:c,need:Math.min(Math.max(0,PRICE-c),l)};
}
function duelFor(me){
  const x=offer(me),t=k=>contenders(x.id).find(c=>c.k===k).t;
  return {...mine(me),duel:x&&{n:x.n,id:x.id,a:t(x.a),b:t(x.b)}};
}

// ---- Live feed ----
const listeners=new Set();
function tell(change,id){
  stateText=null;if(id)ranked.delete(id);else ranked.clear();
  change.seq=++seq;const m=`data: ${JSON.stringify(change)}\n\n`;for(const r of listeners)r.write(m);return change;
}
setInterval(()=>{for(const r of listeners)r.write(': still here\n\n')},25000).unref();

// ---- Changes ----
async function submit(me,id,t){
  const at=Date.now(),k=keyOf(id,t),had=versions[id]?.[me],rest=Math.max(0,(credit.get(me)||0)-PRICE);
  await sql('WITH p AS (INSERT INTO people VALUES($1,$5) ON CONFLICT(person) DO UPDATE SET credit=$5) INSERT INTO versions VALUES($1,$2,$3,$4) ON CONFLICT(person,clause) DO UPDATE SET body=$3,at=$4',[me,id,t,at,rest]);
  (versions[id]??={})[me]={t,at,k};credit.set(me,rest);if(!had)versionRows++;
  return tell({who:me,id,t,at,k},id);
}
async function withdraw(who,id){
  await sql('DELETE FROM versions WHERE person=$1 AND clause=$2',[who,id]);
  if(versions[id]?.[who]){delete versions[id][who];versionRows--;if(!Object.keys(versions[id]).length)delete versions[id]}
  return tell({who,id,t:null},id);
}
async function removePerson(who){
  if(pool){
    const r=await pool.query('SELECT clause,win,lose FROM duels WHERE person=$1',[who]);
    await pool.query('WITH a AS (DELETE FROM versions WHERE person=$1),b AS (DELETE FROM people WHERE person=$1) DELETE FROM duels WHERE person=$1',[who]);
    for(const d of r.rows)countDuel(who,d.clause,d.win,d.lose,-1);
  }
  for(const id in versions)if(versions[id][who]){delete versions[id][who];versionRows--;if(!Object.keys(versions[id]).length)delete versions[id]}
  seen.delete(who);credit.delete(who);
  return tell({reload:true});
}
async function choose(me,n,pick){
  const x=offers.get(me);
  if(!x||x.n!==n)return; // an old tab or a double tap: just hand back the current duel
  if(pick==='skip'){if(!skips.has(me))skips.set(me,new Set());skips.get(me).add(pairOf(x.id,x.a,x.b));offers.delete(me);return}
  if(Date.now()-x.at<500)throw new Refuse(429,'Too quick. Read both first.');
  if(duelRows>=MAX_DUELS)throw new Refuse(507,'The duel book is full.');
  const win=pick==='a'?x.a:x.b,lose=pick==='a'?x.b:x.a,c=(credit.get(me)||0)+1;
  await sql('WITH p AS (INSERT INTO people VALUES($1,$7) ON CONFLICT(person) DO UPDATE SET credit=$7) INSERT INTO duels VALUES($1,$2,$3,$4,$5,$6)',[me,pairOf(x.id,win,lose),x.id,win,lose,Date.now(),c]);
  offers.delete(me);credit.set(me,c);countDuel(me,x.id,win,lose);
  return tell({id:x.id,win,lose},x.id);
}

// ---- Simple rate limits, per minute ----
let hits=new Map();setInterval(()=>{hits=new Map();if(skips.size>5000)skips.clear()},60000).unref();
const over=(key,max)=>{const n=(hits.get(key)||0)+1;hits.set(key,n);return n>max};
const working=new Set(); // one change at a time per person
async function alone(me,f){
  if(working.has(me))throw new Refuse(429,'One thing at a time. Try again.');
  working.add(me);try{return await f()}finally{working.delete(me)}
}

// ---- HTTP ----
class Refuse extends Error{constructor(code,m,extra){super(m);this.code=code;this.extra=extra}}
const HEAD={'X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin',
  'Content-Security-Policy':"default-src 'self';style-src 'self' 'unsafe-inline' https://fonts.googleapis.com;font-src https://fonts.gstatic.com;img-src 'self' data:;frame-ancestors 'none';base-uri 'none';form-action 'self'"};
const FILES={'/':'index.html','/app.js':'app.js','/diff.js':'diff.js','/rank.js':'rank.js','/constitution.js':'constitution.js','/icon.svg':'icon.svg','/admin':'admin.html','/admin.js':'admin.js'};
const TYPES={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.svg':'image/svg+xml'};
const files={};
for(const [url,f] of Object.entries(FILES)){const b=fs.readFileSync(path.join(__dirname,'public',f));files[url]={gz:zlib.gzipSync(b),tag:`"${hash(b).slice(0,16)}"`,type:TYPES[path.extname(f)]}}

const cookies=req=>Object.fromEntries((req.headers.cookie||'').split(/;\s*/).map(c=>c.split('=')).filter(c=>c.length===2));
const cookie=(name,v,age)=>`${name}=${v}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${RENDER?'; Secure':''}`;
const ip=req=>(req.headers['x-forwarded-for']||req.socket.remoteAddress||'').split(',')[0].trim();
function json(res,code,body,extra){res.writeHead(code,{...HEAD,'Content-Type':'application/json','Cache-Control':'no-store',...extra});res.end(JSON.stringify(body))}
async function readJson(req){
  let s='',n=0;
  for await(const c of req.setEncoding('utf8')){n+=c.length;if(n>40000)throw new Refuse(413,'That is too long.');s+=c}
  try{return JSON.parse(s)||{}}catch{throw new Refuse(400,'That request was not readable.')}
}

async function handle(req,res){
  const url=new URL(req.url,'http://x').pathname,ck=cookies(req);
  if(url==='/healthz')return json(res,200,{ok:true});
  const f=files[url];
  if(f&&(req.method==='GET'||req.method==='HEAD')){
    const h={...HEAD,'Content-Type':f.type,'Cache-Control':'no-cache',ETag:f.tag,Vary:'Accept-Encoding'};
    if(req.headers['if-none-match']===f.tag){res.writeHead(304,h);return res.end()}
    const gz=/\bgzip\b/.test(req.headers['accept-encoding']||'');
    res.writeHead(200,gz?{...h,'Content-Encoding':'gzip'}:h);
    return res.end(req.method==='HEAD'?undefined:gz?f.gz:zlib.gunzipSync(f.gz));
  }
  if(!url.startsWith('/api/'))return json(res,404,{error:'Not found.'});

  // The cookie is the secret; the id other people see is its hash.
  const known=/^[0-9a-f]{64}$/.test(ck.vid||''),vid=known?ck.vid:crypto.randomBytes(32).toString('hex'),me=hash(vid).slice(0,24);
  const owner=!!(adminToken&&ck.adm&&same(ck.adm,adminToken));

  if(url==='/api/state'&&req.method==='GET'){
    if(over('s:'+ip(req),300))throw new Refuse(429,'Too many requests. Wait a minute.');
    stateText??=JSON.stringify({seq,duels:duelRows,versions,wins}).slice(1);
    const body=zlib.gzipSync(`{"me":"${me}","owner":${owner},"saved":${!!pool},"you":${JSON.stringify(mine(me))},${stateText}`,{level:4});
    res.writeHead(200,{...HEAD,'Content-Type':'application/json','Content-Encoding':'gzip','Cache-Control':'no-store','Set-Cookie':cookie('vid',vid,YEAR)});
    return res.end(body);
  }
  if(url==='/api/events'&&req.method==='GET'){
    if(listeners.size>=2000)throw new Refuse(503,'Too many people are connected.');
    res.writeHead(200,{...HEAD,'Content-Type':'text/event-stream','Cache-Control':'no-store','X-Accel-Buffering':'no'});
    res.write('retry: 4000\n\n');listeners.add(res);res.on('close',()=>listeners.delete(res));return;
  }

  // Everything below belongs to one person or changes something. JSON plus SameSite cookies keeps other sites out.
  if(!/^application\/json/.test(req.headers['content-type']||''))throw new Refuse(415,'Send JSON.');
  if(url==='/api/admin'&&req.method==='POST'){
    if(over('a:'+ip(req),8)||over('a',60))throw new Refuse(429,'Too many tries. Wait a minute.');
    const {key}=await readJson(req);
    if(!ADMIN_KEY||typeof key!=='string'||!same(key,ADMIN_KEY))throw new Refuse(403,'That key is not right.');
    return json(res,200,{ok:true},{'Set-Cookie':cookie('adm',adminToken,30*86400)});
  }
  let m=url.match(/^\/api\/versions\/([0-9a-f]{24})\/([a-z0-9]+|\*)$/);
  if(m){
    if(!owner)throw new Refuse(403,'Only the owner can do that.');
    if(req.method!=='DELETE')throw new Refuse(405,'Not allowed.');
    if(m[2]==='*')return json(res,200,{change:await removePerson(m[1])});
    if(!CLAUSES.has(m[2]))throw new Refuse(404,'No such clause.');
    return json(res,200,{change:await withdraw(m[1],m[2])});
  }
  if(!known)throw new Refuse(403,'Turn on cookies for this site, then reload the page.');

  if(url==='/api/you'&&req.method==='GET'){if(over('y:'+me,120))throw new Refuse(429,'Too many requests. Wait a minute.');return json(res,200,mine(me))}
  if(url==='/api/duel'){
    if(over('d:'+me,60)||over('di:'+ip(req),600)||over('da',4000))throw new Refuse(429,'That was a lot at once. Wait a minute and try again.');
    if(req.method==='GET')return json(res,200,duelFor(me));
    if(req.method!=='POST')throw new Refuse(405,'Not allowed.');
    const {n,pick}=await readJson(req);
    if(!['a','b','skip'].includes(pick))throw new Refuse(400,'Pick one.');
    const change=await alone(me,()=>choose(me,n,pick));
    return json(res,200,{...duelFor(me),change});
  }
  m=url.match(/^\/api\/mine\/([a-z0-9]+)$/);
  if(!m||!CLAUSES.has(m[1]))throw new Refuse(404,'No such clause.');
  const id=m[1];
  if(over('p:'+me,20)||over('i:'+ip(req),90)||over('all',900))throw new Refuse(429,'That was a lot at once. Wait a minute and try again.');
  if(req.method==='DELETE'){const change=await alone(me,()=>withdraw(me,id));return json(res,200,{change,you:mine(me)})}
  if(req.method!=='PUT')throw new Refuse(405,'Not allowed.');
  const {text}=await readJson(req);
  if(typeof text!=='string')throw new Refuse(400,'There is no text.');
  const t=text.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g,'').trim();
  if(t.length>MAX_TEXT)throw new Refuse(413,`Keep it under ${MAX_TEXT} characters.`);
  if(!t&&!CLAUSES.get(id))throw new Refuse(400,'Write something first.');
  if(t===CLAUSES.get(id))throw new Refuse(400,'That is the original. Change something first.');
  if(versions[id]?.[me]?.t===t)throw new Refuse(400,'That is already your version.');
  if(versionRows>=MAX_VERSIONS&&!versions[id]?.[me])throw new Refuse(507,'The Constitution is full. No new versions fit.');
  const change=await alone(me,()=>{
    const {need}=mine(me);
    if(need)throw new Refuse(402,`Play ${need} more ${need===1?'duel':'duels'} first.`,{you:mine(me)});
    return submit(me,id,t);
  });
  return json(res,200,{change,you:mine(me)});
}
const server=http.createServer((req,res)=>handle(req,res).catch(e=>{
  if(!(e instanceof Refuse))console.error(e);
  if(res.headersSent)return res.end();
  json(res,e instanceof Refuse?e.code:500,{error:e instanceof Refuse?e.message:'That didn’t save. Try again in a moment.',...e.extra});
}));
openDb().then(()=>server.listen(PORT,'0.0.0.0',()=>console.log('Listening on '+PORT))).catch(e=>{console.error('Could not open the database:',e.message);process.exit(1)});
process.on('SIGTERM',()=>{for(const r of listeners)r.end();server.close(()=>process.exit(0));setTimeout(()=>process.exit(0),5000).unref()});
