// Checks the comparison and the duel ranking. Run with: npm test
const assert=require('assert');
const {words,join,diff}=require('./public/diff.js'),{rank}=require('./public/rank.js'),DOC=require('./public/constitution.js');
const apply=(a,b)=>{const A=words(a),B=words(b);let o=[],p=0;for(const h of diff(A,B)){o.push(...A.slice(p,h.a),...B.slice(h.c,h.d));p=h.b}return join([...o,...A.slice(p)])};
const T=DOC.flatMap(g=>g.c.map(c=>c[2]));
T.forEach((t,i)=>{assert.equal(join(words(t)),t);assert.equal(diff(words(t),words(t)).length,0);const u=T[(i+7)%T.length];assert.equal(apply(t,u).replace(/\s/g,''),u.replace(/\s/g,''))});
const v=(who,k)=>({who,k,t:'text '+k}),top=(vs,w)=>rank('base',vs,w)[0].k;
assert.equal(top([],{}),'original');
assert.equal(top([v('p','a')],{}),'original','no duels, no change');
assert.equal(top([v('p','a')],{'a>original':2}),'original','two duels are not enough');
assert.equal(top([v('p','a')],{'a>original':3}),'a');
assert.equal(top([v('p','a')],{'a>original':3,'original>a':3}),'original','a tie keeps the original');
assert.equal(top([v('p','a'),v('q','b')],{'a>original':5,'b>a':4,'a>b':1}),'b','beating the strong one wins');
assert.equal(top([v('p','b')],{'a>original':5,'b>original':3}),'b','withdrawn versions do not count');
assert.deepEqual(rank('base',[v('p','a'),v('q','a')],{}).find(c=>c.k==='a').who,['p','q'],'same text shares a record');
console.log('All checks pass.');
const SEEDS=require('./seeds.js'),base=Object.fromEntries(DOC.flatMap(g=>g.c.map(c=>[c[0],c[2]])));
assert.equal(SEEDS.length,100);assert.equal(new Set(SEEDS.map(s=>s.join())).size,100);
for(const [id,t] of SEEDS){assert(id in base,id);assert(t&&t!==base[id]&&t.length<6000,id)}
console.log('100 starter versions are valid.');
