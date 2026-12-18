// Checks the averaging rules. Run with: npm test
const fs=require('fs'),assert=require('assert');
const {average}=new Function(fs.readFileSync(__dirname+'/public/engine.js','utf8')+';return {average}')();
const DOC=require('./public/constitution.js');
const avg=(base,...v)=>average(base,v).text;
assert.equal(avg('for six Years','for four Years','for eight Years','for twelve Years'),'for eight Years');
assert.equal(avg('Age of twenty five Years','Age of 18 Years','Age of 30 Years'),'Age of twenty four Years');
assert.equal(avg('the people of it','the good people of it','the good kind people of it','the good wise people of it'),'the good people of it');
assert.equal(avg('two thirds of them','three fifths of them','three fifths of them','two thirds of them'),'three fifths of them');
assert.equal(avg('Keep this.','','','Keep this.'),'');
for(const g of DOC)for(const [id,,t] of g.c){assert.equal(average(t,[]).text,t,id);assert.equal(average(t,[t,t]).text,t,id)}
console.log('All averaging checks pass.');
