// Run the embedded chart and interaction logic offline in a minimal test DOM.
const fs = require("node:fs"), vm = require("node:vm"), assert = require("node:assert/strict");
const html = fs.readFileSync(__dirname + "/evolution.html","utf8");
const data = JSON.parse(fs.readFileSync(__dirname + "/evolution.json","utf8"));
const dom = {};
for(const [,id] of html.matchAll(/ id="(\w+)"/g)) dom[id]={value:"",innerHTML:""};
dom.metric.value="strict";
const ctx={document:{getElementById(id){assert(id in dom); return dom[id]}}};
vm.runInNewContext(html.match(/<script>([\s\S]+?)<\/script>/)[1],ctx);
assert.equal(dom.choice.value,data.best);
for (const m of data.models) {
  dom.choice.onchange({target:{value:m.id}});
  assert(dom.detail.innerHTML.includes(m.sha256));
  assert.equal(dom.ranking.innerHTML.split("<tr ").length-1,data.models.length);
  for (const k of ["strict","tg","relaxed"]) {
    dom.metric.value=k; dom.metric.onchange();
    assert(!/NaN|undefined|Infinity/.test(dom.chart.innerHTML));
    assert.equal(dom.chart.innerHTML.split("<circle").length-1,data.models.length);
  }
}
if(data.validation) assert(dom.validation.innerHTML.length>0);
console.log("OK",data.models.length,"models, 3 metrics, best",data.best);
