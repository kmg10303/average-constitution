// The average Constitution: serves the page, stores versions in Postgres, streams changes live.
const http=require('http'),fs=require('fs'),path=require('path'),zlib=require('zlib'),crypto=require('crypto');
const DOC=require('./public/constitution.js');

const {PORT=3000,DATABASE_URL,ADMIN_KEY,RENDER}=process.env;
const CLAUSES=new Map(DOC.flatMap(g=>g.c.map(c=>[c[0],c[2]])));
const MAX_TEXT=6000,MAX_ROWS=20000,YEAR=31536000;
const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
const adminToken=ADMIN_KEY?crypto.createHmac('sha256',ADMIN_KEY).update('admin').digest('hex'):null;
const same=(a,b)=>{const x=Buffer.from(hash(a)),y=Buffer.from(hash(b));return crypto.timingSafeEqual(x,y)};

// ---- Storage: memory is the working copy, Postgres keeps it ----
const versions={};let rows=0,pool=null,stateText=null; // versions: {person:{clause:{t,at}}}
async function openDb(){
  if(!DATABASE_URL){console.warn('No DATABASE_URL: versions are kept in memory only.');return}
  const {Pool}=require('pg');pool=new Pool({connectionString:DATABASE_URL,max:5});
  pool.on('error',e=>console.error('Database connection lost:',e.message));
  for(let i=1;;i++){
    try{
      await pool.query('CREATE TABLE IF NOT EXISTS versions(person text NOT NULL,clause text NOT NULL,body text NOT NULL,at bigint NOT NULL,PRIMARY KEY(person,clause))');
      const r=await pool.query('SELECT person,clause,body,at FROM versions');
      for(const v of r.rows)(versions[v.person]??={})[v.clause]={t:v.body,at:Number(v.at)};
      rows=r.rowCount;console.log(`Loaded ${rows} versions.`);return;
    }catch(e){
      if(i===10)throw e;
      console.warn(`Database not ready (${e.message}), retrying.`);await new Promise(r=>setTimeout(r,3000));
    }
  }
}
async function put(who,id,t){
  const at=Date.now(),had=versions[who]?.[id];
  if(pool)await pool.query('INSERT INTO versions VALUES($1,$2,$3,$4) ON CONFLICT(person,clause) DO UPDATE SET body=$3,at=$4',[who,id,t,at]);
  (versions[who]??={})[id]={t,at};if(!had)rows++;
  return tell({who,id,t,at});
}
async function del(who,id){ // id '*' removes everything by that person
  if(pool)await pool.query("DELETE FROM versions WHERE person=$1 AND (clause=$2 OR $2='*')",[who,id]);
  const mine=versions[who]||{};
  for(const k of id==='*'?Object.keys(mine):[id])if(mine[k]){delete mine[k];rows--}
  if(!Object.keys(mine).length)delete versions[who];
  return tell({who,id,t:null});
}

// ---- Live feed ----
const listeners=new Set();
function tell(change){stateText=null;const m=`data: ${JSON.stringify(change)}\n\n`;for(const r of listeners)r.write(m);return change}
setInterval(()=>{for(const r of listeners)r.write(': still here\n\n')},25000).unref();

// ---- Simple rate limits, per minute ----
let hits=new Map();setInterval(()=>{hits=new Map()},60000).unref();
const over=(key,max)=>{const n=(hits.get(key)||0)+1;hits.set(key,n);return n>max};

// ---- HTTP ----
class Refuse extends Error{constructor(code,m){super(m);this.code=code}}
const HEAD={'X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin',
  'Content-Security-Policy':"default-src 'self';style-src 'self' 'unsafe-inline' https://fonts.googleapis.com;font-src https://fonts.gstatic.com;img-src 'self' data:;frame-ancestors 'none';base-uri 'none';form-action 'self'"};
const FILES={'/':'index.html','/app.js':'app.js','/engine.js':'engine.js','/constitution.js':'constitution.js','/icon.svg':'icon.svg','/admin':'admin.html','/admin.js':'admin.js'};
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
    stateText??=JSON.stringify(versions);
    const body=zlib.gzipSync(`{"me":"${me}","owner":${owner},"saved":${!!pool},"versions":${stateText}}`,{level:4});
    res.writeHead(200,{...HEAD,'Content-Type':'application/json','Content-Encoding':'gzip','Cache-Control':'no-store','Set-Cookie':cookie('vid',vid,YEAR)});
    return res.end(body);
  }
  if(url==='/api/events'&&req.method==='GET'){
    if(listeners.size>=2000)throw new Refuse(503,'Too many people are connected.');
    res.writeHead(200,{...HEAD,'Content-Type':'text/event-stream','Cache-Control':'no-store','X-Accel-Buffering':'no'});
    res.write('retry: 4000\n\n');listeners.add(res);res.on('close',()=>listeners.delete(res));return;
  }

  // Everything below changes something. JSON plus SameSite cookies keeps other sites out.
  if(!/^application\/json/.test(req.headers['content-type']||''))throw new Refuse(415,'Send JSON.');
  if(url==='/api/admin'&&req.method==='POST'){
    if(over('a:'+ip(req),8)||over('a',60))throw new Refuse(429,'Too many tries. Wait a minute.');
    const {key}=await readJson(req);
    if(!ADMIN_KEY||typeof key!=='string'||!same(key,ADMIN_KEY))throw new Refuse(403,'That key is not right.');
    return json(res,200,{ok:true},{'Set-Cookie':cookie('adm',adminToken,30*86400)});
  }
  const m=url.match(/^\/api\/(?:mine|versions\/([0-9a-f]{24}))\/([a-z0-9]+|\*)$/);
  if(!m)throw new Refuse(404,'Not found.');
  const [,who,id]=m;
  if(who){
    if(!owner)throw new Refuse(403,'Only the owner can do that.');
    if(req.method!=='DELETE')throw new Refuse(405,'Not allowed.');
    if(id!=='*'&&!CLAUSES.has(id))throw new Refuse(404,'No such clause.');
    return json(res,200,await del(who,id));
  }
  if(!CLAUSES.has(id))throw new Refuse(404,'No such clause.');
  if(!known)throw new Refuse(403,'Turn on cookies for this site, then reload the page.');
  if(over('p:'+me,20)||over('i:'+ip(req),90)||over('all',900))throw new Refuse(429,'That was a lot at once. Wait a minute and try again.');
  if(req.method==='DELETE')return json(res,200,await del(me,id));
  if(req.method!=='PUT')throw new Refuse(405,'Not allowed.');
  const {text}=await readJson(req);
  if(typeof text!=='string')throw new Refuse(400,'There is no text.');
  const t=text.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g,'').trim();
  if(t.length>MAX_TEXT)throw new Refuse(413,`Keep it under ${MAX_TEXT} characters.`);
  if(!t&&!CLAUSES.get(id))throw new Refuse(400,'Write something first.');
  if(rows>=MAX_ROWS&&!versions[me]?.[id])throw new Refuse(507,'The Constitution is full. No new versions fit.');
  return json(res,200,await put(me,id,t));
}
const server=http.createServer((req,res)=>handle(req,res).catch(e=>{
  if(!(e instanceof Refuse))console.error(e);
  if(res.headersSent)return res.end();
  json(res,e instanceof Refuse?e.code:500,{error:e instanceof Refuse?e.message:'That didn’t save. Try again in a moment.'});
}));
openDb().then(()=>server.listen(PORT,'0.0.0.0',()=>console.log('Listening on '+PORT))).catch(e=>{console.error('Could not open the database:',e.message);process.exit(1)});
process.on('SIGTERM',()=>{for(const r of listeners)r.end();server.close(()=>process.exit(0));setTimeout(()=>process.exit(0),5000).unref()});
