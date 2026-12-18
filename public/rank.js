// Ranks the versions of one clause from duel results. Used by the page and the server.
const MIN_DUELS=3; // a version needs this many duels before it can replace the original
// versions: [{who,t,k}], wins: {"winner>loser": count}. Returns contenders, best first.
function rank(base,versions,wins){
  const by=new Map([['original',{k:'original',t:base,who:[],w:0,l:0,s:1}]]);
  for(const v of versions){
    if(!by.has(v.k))by.set(v.k,{k:v.k,t:v.t,who:[],w:0,l:0,s:1});
    by.get(v.k).who.push(v.who);
  }
  const C=[...by.values()],met=new Map(C.map(c=>[c,[]]));
  for(const key in wins||{}){
    const [w,l]=key.split('>').map(k=>by.get(k)),n=wins[key];
    if(!w||!l)continue; // that version was withdrawn
    w.w+=n;l.l+=n;met.get(w).push([l,n]);met.get(l).push([w,n]);
  }
  // Bradley-Terry strengths. Everyone starts with one pretend win and loss, so nobody leads on luck.
  for(let i=0;i<40;i++){
    const next=C.map(c=>(1+c.w)/(2/(c.s+1)+met.get(c).reduce((s,[o,n])=>s+n/(c.s+o.s),0)));
    C.forEach((c,i)=>{c.s=next[i]});
  }
  const ready=c=>c.k==='original'||c.w+c.l>=MIN_DUELS;
  return C.sort((a,b)=>ready(b)-ready(a)||(Math.abs(b.s-a.s)>1e-6?b.s-a.s:(b.k==='original')-(a.k==='original')));
}
if(typeof module!=='undefined')module.exports={rank,MIN_DUELS};
