"use strict";
const $ = id => document.getElementById(id);
const token = document.querySelector('meta[name="nano-csrf"]').content;
let mode = "agent", busy = false, pending = null;

function sync(){
  $("send").disabled = busy || !!pending;
  $("chat").disabled = $("agent").disabled = busy || !!pending;
  $("clear").disabled = busy || !!pending;
  $("approve").disabled = $("cancel").disabled = busy;
  $("prompt").disabled = busy || !!pending;
  $("chat").setAttribute("aria-pressed", String(mode === "chat"));
  $("agent").setAttribute("aria-pressed", String(mode === "agent"));
  $("hint").textContent = mode === "agent" ? "Escrituras con confirmación" : "Solo conversación";
}

function add(text, kind, metrics){
  $("welcome").hidden = true;
  const card = document.createElement("div");
  card.className = "message " + kind;
  card.textContent = text;
  if(metrics){
    const meta = document.createElement("small");
    const speed = typeof metrics.tps === "number" ? metrics.tps.toFixed(2) + " tok/s" : "sin medición de generación";
    const count = metrics.tokens == null ? "" : metrics.tokens + " tokens · ";
    const elapsed = typeof metrics.wall_ms === "number" ? " · " + (metrics.wall_ms/1000).toFixed(2) + " s total" : "";
    meta.textContent = count + speed + elapsed + (metrics.routing === 'pdf_explicit' ? ' · PDF: ruta asistida' : '');
    card.appendChild(meta);
  }
  $("messages").appendChild(card);
  card.scrollIntoView({block:"end"});
}

async function request(path, payload){
  const res = await fetch(path, {method:"POST",
    headers:{"Content-Type":"application/json","X-Nano-CSRF":token},
    body:JSON.stringify(payload)});
  const data = await res.json();
  if(!res.ok) throw Error(data.error || "Error local");
  return data;
}

async function send(){
  const prompt = $("prompt").value.trim();
  if(!prompt || busy || pending) return;
  add(prompt, "user");
  $("prompt").value = "";
  busy = true; sync();
  try {
    const d = await request("/api/message", {mode, prompt});
    if(d.status === "pending"){
      pending = d.id;
      $("target").textContent = d.action.tool + ": " + d.action.path + (d.action.tool === "create_pdf" ? " · " + d.action.title + " · estilo " + d.action.style : "");
      $("preview").textContent = d.action.content ?? "(Carpeta nueva)";
      $("pending").hidden = false;
      add("Acción propuesta. Todavía no se creó nada.", "assistant", d.metrics);
      $("pending").scrollIntoView({block:"end"});
    }else{
      const prefix = d.status === "executed" ? "Herramienta: " + d.tool + "\n" : "";
      add(prefix + d.result, "assistant", d.metrics);
    }
  }catch(e){add("Bloqueado / error: " + e.message, "error");}
  finally{busy = false; sync();}
}

async function resolve(approve){
  if(!pending || busy) return;
  busy = true; sync();
  try{
    const d = await request("/api/confirm", {id:pending, approve});
    add(d.result, "assistant");
    pending = null; $("pending").hidden = true;
  }catch(e){
    add("Confirmación fallida: " + e.message + "\nSi la solicitud ya se procesó, verificá la carpeta antes de repetir.", "error");
    // The token might already be consumed; offer a fresh turn, never retry a write automatically.
    pending = null; $("pending").hidden = true;
  }finally{busy = false; sync();}
}

$("send").addEventListener("click", send);
$("prompt").addEventListener("keydown", e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();send();}});
$("chat").addEventListener("click", ()=>{mode="chat";sync();});
$("agent").addEventListener("click", ()=>{mode="agent";sync();});
$("approve").addEventListener("click", ()=>resolve(true));
$("cancel").addEventListener("click", ()=>resolve(false));
$("clear").addEventListener("click", ()=>{$("messages").replaceChildren();$("welcome").hidden=false;});
sync();
