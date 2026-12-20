// Offline Chromium smoke test. No server, user profile, browser extension or external data.
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { pathToFileURL } = require("node:url");
const assert = require("node:assert/strict");

const local = (...parts) => path.join(__dirname, ...parts);
const output = local("../../benchmarks/international/ui");
const read = name => fs.readFileSync(local(name), "utf8");
const chrome = [process.env.CHROME, "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"].find(p => p && fs.existsSync(p));
assert(chrome, "Set CHROME to an installed Chromium executable");
fs.mkdirSync(output, {recursive:true});
const page = read("../index.html");
const section = page.slice(page.indexOf('<link rel="stylesheet"'), page.indexOf('<small id="ng1"'));
assert(read("../report.py").includes(section), "Regenerating NG1 would drop the new dashboard");
const test = () => {
  try {
    const $ = q => document.querySelector("#international "+q);
    const buttons = document.querySelectorAll("#international button[data-section]");
    const check = (ok, msg) => { if (!ok) throw Error(msg); };
    const change = (target, value) => {
      target.value = value;
      target.dispatchEvent(new Event("change", {bubbles:true}));
    };
    check(buttons.length === 12, "navigation");
    const open = key => $('button[data-section="'+key+'"]').click();
    for (const button of buttons) {
      button.click();
      const key = button.dataset.section;
      check($("#viewName").textContent.startsWith(key+" "), "title "+key);
      check($("tbody"), "no rows "+key);
      for (const target of document.querySelectorAll("#international select[data-group]")) {
        const sel = 'select[data-group="'+target.dataset.group+'"]';
        for (const item of target.options) {
          change($(sel), item.value);
          check(!/undefined|NaN|Infinity/.test($("#protocols").textContent), "invalid data "+key);
          check(document.documentElement.scrollWidth <= innerWidth, "overflow "+key);
        }
      }
    }
    open("B");
    check($("tbody").rows.length === 15, "B count");
    $("#top").click();
    check($("tbody").rows.length === 10, "top ten");
    $("#top").click();
    open("A");
    check($("tbody").rows.length === 10 && $("tbody").textContent.includes("Qwen2.5"), "A count");
    open("J");
    change($("#limit"), "300");
    check(!$("table"), "filter");
    change($("#limit"), "500");
    check($("tbody").rows.length === 3, "paired models");
    check(document.querySelectorAll("#international .axis").length === globalThis.duodecimData.comparisons.length, "intervals");
    check($(".axis i").getBoundingClientRect().width > 0, "visible interval");
    open("H");
    check(document.querySelectorAll("#international table").length === 2, "isolated sources");
    open("L");
    check($("#protocols").textContent.includes("70,59"), "corrected rejection");
    open("B");
    document.activeElement.blur();
    scrollTo(0, 0);
    parent.postMessage("PASS "+innerWidth, "*");
  } catch (error) {
    parent.postMessage("FAILED "+error.message, "*");
  }
};

const html = page.replace('<link rel="stylesheet" href="international/dashboard.css">',
                           () => "<style>"+read("dashboard.css")+"</style>")
  .replace(/<script src="international\/([^"]+)"><\/script>/g,
           (_, file) => "<script>"+read(file)+"</script>")
  .replace("</html>", () => "<script>("+test.toString()+")()</script></html>");
for (const width of [390, 1280]) {
  const fixture = path.join(output, "test-"+width+".html");
  fs.writeFileSync(fixture, '<!doctype html><style>body{margin:0}iframe{border:0}</style>'+
    '<script>onmessage=e=>document.title=e.data</script><iframe height="1350" width="'+width+'" srcdoc="'+
    html.replaceAll("&", "&amp;").replaceAll('"', "&quot;")+'"></iframe>');
  const proc = spawnSync(chrome, ["--headless", "--disable-gpu", "--no-first-run",
    "--no-default-browser-check", "--disable-extensions", "--disable-background-networking", "--disable-sync",
    "--disable-component-update", "--user-data-dir="+path.join(output,"profile"),
    "--window-size="+Math.max(520,width+30)+",1370", "--virtual-time-budget=3000",
    "--screenshot="+path.join(output, width+".png"), "--dump-dom", pathToFileURL(fixture).href],
    {encoding:"utf8", timeout:45000, windowsHide:true, maxBuffer:4*1024*1024});
  assert.equal(proc.status, 0, proc.error?.message || proc.stderr);
  const title = proc.stdout.match(/<title>([^<]+)<\/title>/)?.[1];
  assert.equal(title, "PASS "+width, proc.stderr);
  console.log("Dashboard verified at width",width);
}
