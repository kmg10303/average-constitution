// ---- The averaging engine: many texts in, one text out ----
const UNIT='zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const TENS='- - twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
const MULT={hundred:100,thousand:1000,million:1e6};
const NW='(?:'+[...UNIT,...TENS.slice(2),...Object.keys(MULT)].join('|')+')\\b';
const TOK=new RegExp(`(\\s*)(${NW}(?:[\\s-]+(?:(?<=(?:hundred|thousand|million)[\\s-]+)and\\s+)?${NW})*|\\d{1,3}(?:,\\d{3})+|[\\p{L}\\p{N}]+(?:[’'-][\\p{L}\\p{N}]+)*|[^\\s\\p{L}\\p{N}])`,'giu');
const FRAC=/^(half|halves|thirds?|fourths?|quarters?|fifths?|sixths?|tenths?)$/i;
const NUMW=new RegExp('^'+NW,'i');
function parseNum(s){
  if(/^\d[\d,]*$/.test(s))return +s.replace(/,/g,'');
  if(!NUMW.test(s))return null;
  let total=0,cur=0;
  for(const w of s.toLowerCase().split(/[\s-]+/)){
    if(w==='and')continue;
    if(w==='hundred')cur=(cur||1)*100;
    else if(MULT[w]){total+=(cur||1)*MULT[w];cur=0}
    else cur+=UNIT.includes(w)?UNIT.indexOf(w):TENS.indexOf(w)*10;
  }
  return total+cur;
}
function numWords(n){
  if(n<20)return UNIT[n];
  if(n<100)return TENS[Math.floor(n/10)]+(n%10?' '+UNIT[n%10]:'');
  for(const [w,m] of [['million',1e6],['thousand',1000],['hundred',100]])
    if(n>=m)return numWords(Math.floor(n/m))+' '+w+(n%m?(n%m<100?' and ':' ')+numWords(n%m):'');
}
// tokens: s text, sp whitespace before it, n numeric value or null, k comparison key
function tokens(text){
  const out=[];
  for(const m of text.matchAll(TOK)){const n=parseNum(m[2]);out.push({s:m[2],sp:m[1],n,k:n===null?m[2].replace(/’/g,"'"):'#'+n})}
  return out;
}
const isWord=c=>!!c&&/[\p{L}\p{N}]/u.test(c);
function gap(prev,t){ // the space to put before token t when it follows text prev
  if(!prev)return '';
  return t.sp||(isWord(prev.slice(-1))&&isWord(t.s[0])?' ':'');
}
function join(ts){let o='';for(const t of ts)o+=gap(o,t)+t.s;return o}

// Word-level diff of b against a: hunks {a,b,r} meaning "replace a[a..b) with r"
function diff(A,B){
  let s=0,e=0;
  while(s<A.length&&s<B.length&&A[s].k===B[s].k)s++;
  while(e<A.length-s&&e<B.length-s&&A[A.length-1-e].k===B[B.length-1-e].k)e++;
  const n=A.length-s-e,m=B.length-s-e,W=m+1,D=new Uint16Array((n+1)*W);
  for(let i=n-1;i>=0;i--)for(let j=m-1;j>=0;j--)
    D[i*W+j]=A[s+i].k===B[s+j].k?D[(i+1)*W+j+1]+1:Math.max(D[(i+1)*W+j],D[i*W+j+1]);
  let hs=[],i=0,j=0,cur=null;
  const open=()=>cur||(cur={a:s+i,b:s+i,r:[]},hs.push(cur),cur);
  while(i<n||j<m){
    if(i<n&&j<m&&A[s+i].k===B[s+j].k){cur=null;i++;j++}
    else if(j>=m||(i<n&&D[(i+1)*W+j]>=D[i*W+j+1])){open();i++;cur.b=s+i}
    else{open();cur.r.push(B[s+j]);j++}
  }
  // two big rewrites separated by a stray matching word are really one rewrite
  const size=h=>Math.max(h.b-h.a,h.r.length),out=[];
  for(const h of hs){
    const p=out[out.length-1],g=p?h.a-p.b:0;
    if(p&&size(p)>=Math.max(3,2*g)&&size(h)>=Math.max(3,2*g)){p.r=[...p.r,...A.slice(p.b,h.a),...h.r];p.b=h.b}
    else out.push({...h});
  }
  // a number swapped for a number stands on its own, so it can be averaged
  return out.flatMap(h=>{
    const L=h.b-h.a,R=h.r.length;
    if(!L||!R||FRAC.test((A[h.a+1]||{}).s)||FRAC.test((h.r[1]||{}).s))return [h];
    if(A[h.a].n!==null&&h.r[0].n!==null)
      return [{a:h.a,b:h.a+1,r:[h.r[0]],num:true},...(L>1||R>1?[{a:h.a+1,b:h.b,r:h.r.slice(1)}]:[])];
    if(A[h.b-1].n!==null&&h.r[R-1].n!==null)
      return [{a:h.a,b:h.b-1,r:h.r.slice(0,-1)},{a:h.b-1,b:h.b,r:[h.r[R-1]],num:true}];
    return [h];
  });
}
function distance(a,b){ // word edit distance
  let p=Array.from({length:b.length+1},(_,i)=>i);
  for(let i=1;i<=a.length;i++){
    const c=[i];
    for(let j=1;j<=b.length;j++)c[j]=Math.min(p[j]+1,c[j-1]+1,p[j-1]+(a[i-1].k===b[j-1].k?0:1));
    p=c;
  }
  return p[b.length];
}
// base text + submitted texts -> {text, parts:[{old,out,spot?}], spots}
function average(base,subs){
  const A=tokens(base),all=[];
  const people=subs.map(t=>diff(A,tokens(t)));
  people.forEach((hs,i)=>hs.forEach(h=>all.push({...h,i})));
  all.sort((x,y)=>x.a-y.a||x.b-y.b);
  const spots=[];
  for(const h of all){
    const R=spots[spots.length-1];
    const meets=R&&(h.a<R.b||(h.a===R.b&&(h.a===h.b||R.a===R.b)&&!h.num&&!R.num));
    if(meets){R.b=Math.max(R.b,h.b);R.num=R.num&&h.num;R.hs.push(h)}
    else spots.push({a:h.a,b:h.b,num:h.num,hs:[h]});
  }
  const parts=[];let pos=0;
  for(const R of spots){
    if(R.a>pos)parts.push({old:A.slice(pos,R.a),out:A.slice(pos,R.a)});
    pos=R.b;
    const old=A.slice(R.a,R.b),vs=new Map();
    const add=(ts,n)=>{const k=ts.map(t=>t.k).join(' ');const v=vs.get(k)||{ts,n:0,k};v.n+=n;vs.set(k,v);return v};
    const orig=add(old,0);orig.orig=true;
    subs.forEach((_,i)=>{
      const ts=[];let p=R.a;
      for(const h of R.hs)if(h.i===i){ts.push(...A.slice(p,h.a),...h.r);p=h.b}
      ts.push(...A.slice(p,R.b));add(ts,1);
    });
    const V=[...vs.values()],cast=V.filter(v=>v.n),next=A[R.b];
    const spot={votes:cast.map(v=>({text:join(v.ts),n:v.n,orig:!!v.orig})).sort((x,y)=>y.n-x.n),total:subs.length};
    let out;
    const frac=next&&(next.s==='-'||FRAC.test(next.s));
    if(cast.every(v=>v.ts.length===1&&v.ts[0].n!==null)&&old.length===1&&!frac){
      const mean=cast.reduce((s,v)=>s+v.ts[0].n*v.n,0)/subs.length,n=Math.round(mean),o=old[0];
      let s=/^\d/.test(o.s)?String(n):numWords(n);
      if(o.s.includes('-'))s=s.replace(/ (?=\w+$)/,'-');
      if(/^\p{Lu}/u.test(o.s))s=s[0].toUpperCase()+s.slice(1);
      out=n===o.n?old:[{s,sp:o.sp,n,k:'#'+n}];
      spot.mean=mean;
    }else{
      // the wording with the smallest total distance to everyone's wording
      const cand=[...V].sort((x,y)=>y.n-x.n).slice(0,30);let best=Infinity;
      for(const c of cand){
        const d=cast.reduce((s,v)=>s+(v===c?0:v.n*distance(c.ts,v.ts)),0);
        if(d<best||(d===best&&c.orig)){best=d;out=c.ts}
      }
    }
    spot.out=join(out);spot.old=join(old);
    spot.changed=out.map(t=>t.k).join(' ')!==orig.k;
    parts.push({old,out,spot});
  }
  if(pos<A.length)parts.push({old:A.slice(pos),out:A.slice(pos)});
  return {text:join(parts.flatMap(p=>p.out)),parts,spots:parts.filter(p=>p.spot).map(p=>p.spot)};
}
