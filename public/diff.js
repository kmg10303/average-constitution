// Word-level comparison of two texts, used to highlight what changed.
const TOKEN=/(\s*)([\p{L}\p{N}]+(?:[’'-][\p{L}\p{N}]+)*|[^\s\p{L}\p{N}])/gu;
const words=text=>[...text.matchAll(TOKEN)].map(m=>({sp:m[1],s:m[2]}));
const join=ts=>ts.map((t,i)=>(i?t.sp:'')+t.s).join('');
// Returns hunks {a,b,c,d}: A[a..b) was replaced by B[c..d)
function diff(A,B){
  let s=0,e=0;
  while(s<A.length&&s<B.length&&A[s].s===B[s].s)s++;
  while(e<A.length-s&&e<B.length-s&&A[A.length-1-e].s===B[B.length-1-e].s)e++;
  const n=A.length-s-e,m=B.length-s-e,W=m+1,D=new Uint16Array((n+1)*W);
  for(let i=n-1;i>=0;i--)for(let j=m-1;j>=0;j--)
    D[i*W+j]=A[s+i].s===B[s+j].s?D[(i+1)*W+j+1]+1:Math.max(D[(i+1)*W+j],D[i*W+j+1]);
  const hs=[];let i=0,j=0,h=null;
  while(i<n||j<m){
    if(i<n&&j<m&&A[s+i].s===B[s+j].s){h=null;i++;j++;continue}
    if(!h)hs.push(h={a:s+i,b:s+i,c:s+j,d:s+j});
    if(j>=m||(i<n&&D[(i+1)*W+j]>=D[i*W+j+1]))h.b=s+ ++i;else h.d=s+ ++j;
  }
  // two big rewrites around a stray matching word read better as one
  const size=h=>Math.max(h.b-h.a,h.d-h.c),out=[];
  for(const h of hs){
    const p=out[out.length-1],g=p?h.a-p.b:0;
    if(p&&size(p)>=Math.max(3,2*g)&&size(h)>=Math.max(3,2*g)){p.b=h.b;p.d=h.d}else out.push({...h});
  }
  return out;
}
if(typeof module!=='undefined')module.exports={words,join,diff};
