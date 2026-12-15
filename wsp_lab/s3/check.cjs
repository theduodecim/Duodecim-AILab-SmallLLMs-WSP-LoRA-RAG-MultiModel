const fs=require("node:fs"), vm=require("node:vm"), assert=require("node:assert/strict");
const html=fs.readFileSync(__dirname+"/index.html","utf8"), data=JSON.parse(fs.readFileSync(__dirname+"/metrics.json","utf8"));
const dom={};
for(const [,k] of html.matchAll(/ id="([a-zA-Z]+)"/g)) dom[k]={value:"",innerHTML:""};
dom.metric.value="coverage";
vm.runInNewContext(html.match(/<script>([\s\S]*?)<\/script>/)[1],{document:{getElementById:k=>dom[k]}});
for(const [id,m] of Object.entries(data)){
 dom.choose.onchange({target:{value:id}});
 assert(dom.details.innerHTML.includes(m.sha256));
 for (const k of ["coverage","factual","history","tg"]){
  dom.metric.value=k;
  dom.metric.onchange();
  assert.equal(dom.plot.innerHTML.split("<circle").length-1,Object.keys(data).length);
  assert(!/NaN|Infinity|undefined/.test(dom.plot.innerHTML));
 }
 assert.equal(dom.bars.innerHTML.split('class="bar"').length-1,6);
}
if(fs.existsSync(__dirname+"/confirmation.json"))assert(dom.valid.innerHTML.includes("exactos"));
console.log("Verified",Object.keys(data).length,"models, 4 metrics and 6 groups");
