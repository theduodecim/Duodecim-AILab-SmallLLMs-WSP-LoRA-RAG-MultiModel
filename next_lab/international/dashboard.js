/* Offline progressive enhancement. Each group defines one comparison protocol. */
(() => {
  const root = document.querySelector("#international");
  const data = globalThis.duodecimData;
  if (!data || !root) return;

  const labels = { ifeval: "IFEval · prompt estricto", sickr: "SICK-R · ρ", gsm8k: "GSM8K · estricto",
                   gsm8k_flexible: "GSM8K · flexible" };
  const method = "../docs/progress/2026-12-19-international.md";
  const locale = "es-AR";
  const views = new Map();
  const esc = s => String(s).replaceAll("&", "&amp;").replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;").replaceAll('"', "&quot;");
  const number = (x, digits = 2, signed = false) => x == null ? "—" :
    x.toLocaleString(locale, { maximumFractionDigits: digits, minimumFractionDigits: digits,
                              signDisplay: signed ? "exceptZero" : "auto" });
  const badge = state => '<b class="tag" data-state="'+esc(state)+'">'+esc(state)+'</b>';
  const button = key => '<button type="button" data-section="'+key+'" aria-pressed="false"><b>'+
    key+'</b>'+esc(data.tables[key])+'</button>';
  let section = "J";
  const deepLink = /^#international-([A-L])$/.exec(location.hash);
  if (deepLink) section = deepLink[1];

  root.innerHTML = `
    <header>
      <small>DUODECIMMODEL &nbsp; / &nbsp; 19 DIC 2026</small>
      <h1>Comparación internacional</h1>
      <p>¿Qué cambia al modificar los pesos de un modelo de 354,48 millones de parámetros?</p>
      <nav aria-label="Documentación">
        <a href="${method}">Método y evidencia</a>
        <a href="international/results/comparison.csv" download>Descargar CSV</a>
        <a href="#ng1">Resultados NG1 ↓</a>
        <a href="../docs/architecture/index.html">Atlas de arquitectura</a>
      </nav>
    </header>
    <nav class="categories" aria-label="Tablas A a L">
      ${["J", "A", "B", "C", "D", "E", "F", "G", "H", "I", "K", "L"].map(button).join("")}
    </nav>
    <section class="toolbar">
      <h2 id="viewName"></h2>
      <label>Parámetros
        <select id="limit">
          <option value="1000">Hasta 1.000 M</option>
          <option value="500">Hasta 500 M</option>
          <option value="400">Hasta 400 M</option>
          <option value="300">Hasta 300 M</option>
        </select>
      </label>
      <label id="topControl"><input id="top" type="checkbox"> Top 10 por protocolo</label>
    </section>
    <p id="notice" role="status"></p>
    <section id="protocols" aria-labelledby="viewName"></section>
    <aside>Sin posición general para los tres GGUF. Ai2 mide modelos base y el estudio Sphota exige una batería más amplia.
      Los puestos solo tienen sentido dentro de cada grupo visible. Un guion indica un dato ausente.</aside>
  `;
  const $ = id => root.querySelector("#"+id);
  if (section === "A") {
    $("limit").value = "500";
    $("limit").options[0].disabled = true;
  }
  const links = sources => sources.map(([title, url]) =>
    '<a href="'+esc(url)+'">'+esc(title)+'</a>').join(" · ");

  function table(caption, cols, content) {
    return `<div class="matrix" tabindex="0" role="region" aria-label="${esc(caption)}">
      <table aria-label="${esc(caption)}"><thead><tr>
      ${cols.map(c => '<th scope="col">'+esc(c)+'</th>').join("")}
      </tr></thead><tbody>${content}</tbody></table></div>`;
  }

  function deltaTable() {
    const charts = Object.entries(labels).map(([task, title]) => {
      const pairs = data.comparisons.filter(c => c.task === task && c.interval);
      if (!pairs.length) return "";
      const decimals = task === "sickr" ? 5 : 2;
      const unit = task === "sickr" ? " ρ" : " pp";
      const factor = task === "sickr" ? 1000 : 1;
      const extent = Math.ceil(factor*Math.max(...pairs.flatMap(c => c.interval.map(Math.abs))))/factor || 1;
      const pos = x => (50+50*x/extent).toFixed(4)+"%";
      return `<section class="forest"><h4>${title}</h4>${pairs.map(c => {
        const [lo, hi] = c.interval;
        const color = c.delta > 0 ? "gain" : c.delta < 0 ? "loss" : "";
        return `<section class="estimate"><b>${esc(c.label)}</b>
          <strong class="${color}">${number(c.delta, decimals, true)}${unit}</strong>
          <div class="axis" aria-hidden="true">
            <i class="${color}" style="left:${pos(lo)};right:${pos(-hi)}"></i>
            <b class="${color}" style="left:${pos(c.delta)}"></b>
          </div></section>`;
      }).join("")}<section class="ticks" aria-hidden="true"><b>−${number(extent, decimals)}</b>
          <b>0</b><b>+${number(extent, decimals)}</b></section></section>`;
    }).join("");
    const rows = data.comparisons.map(c => {
      const rho = c.task === "sickr";
      const digits = rho ? 5 : 2;
      const interval = c.interval?.map(x => number(x, digits, true)).join(" a ") ?? "—";
      return `<tr><th scope="row">${esc(c.label)}</th>
        <td>${labels[c.task]}</td>
        <td class="${c.delta > 0 ? "gain" : c.delta < 0 ? "loss" : ""}">${number(c.delta, digits, true)} ${rho ? "ρ" : "pp"}</td>
        <td>${number(c.relative, 2, true)} %</td><td>${interval}</td>
        <td>${rho ? "—" : c.wins+" / "+c.losses}</td><td>${number(c.p, 3)}</td></tr>`;
    }).join("");
    return `<section class="group"><h3>Cambios frente al Original</h3>
      <p>El punto marca la diferencia observada y la línea horizontal su intervalo del 95 % por remuestreo pareado.
      El centro indica que no hubo cambio. Cada prueba usa una escala propia.</p>
      <section class="plots">${charts}</section>
      ${table("Comparación pareada", ["Modelo", "Prueba", "Diferencia", "Relativa", "IC 95 % del cambio", "Gana / pierde", "p exacta"], rows)}
      <p class="foot">McNemar exacta compara aciertos por pregunta, sin ajuste por comparaciones múltiples.
      En SICK-R se agrupan las frases conectadas. La diferencia relativa en ρ es solo descriptiva.</p></section>`;
  }

  function renderGroup(group, index, limit, top) {
    const {title, columns, sources, status, order, note} = group;
    const rank = order === "rank";
    const selected = views.get(index) ?? 0;
    let rows = group.rows.filter(r => r[1] <= limit);
    if (!rows.length) return "";
    const value = row => row[2+selected];
    const count = rows.filter(r => value(r) != null).length;
    if (rank) {
      rows.sort((a, b) => (value(b) ?? -Infinity) - (value(a) ?? -Infinity));
      if (top && count > 10) rows = rows.filter(r => value(r) >= value(rows[9]) && value(r) != null);
    }
    const maxima = columns.map((_, i) => Math.max(0, ...rows.map(r => r[i+2] ?? 0)));
    let place;
    const html = rows.map((row, i) => {
      if (!i || value(row) !== value(rows[i-1])) place = i+1;
      const position = rank && value(row) != null ? '<em>'+place+'</em> ' : "";
      const model = esc(row[0]);
      const size = group.key === "L" ? "" : '<td>'+number(row[1], row[1] % 1 ? 2 : 0)+'</td>';
      const cells = row.slice(2).map((x, col) => {
        const digits = group.digits ?? (columns[col].includes("ρ") ? 4 : Number.isInteger(x) ? 0 : 2);
        if (x == null) return "<td>—</td>";
        const width = maxima[col] ? Math.max(0, x/maxima[col]*100) : 0;
        const mark = group.key === "J" || col === selected;
        const bar = mark ? ' class="bar" style="--pct:'+width.toFixed(2)+'%"' : "";
        return '<td'+bar+'>'+number(x, digits)+'</td>';
      }).join("");
      return '<tr><th scope="row">'+position+model+'</th>'+size+cells+'</tr>';
    }).join("");
    const controls = columns.length > 1 && group.key !== "J" ?
      `<label>${rank ? "Ordenar por" : "Barras"}
        <select data-group="${index}" aria-label="Métrica de ${esc(title)}">
          ${columns.map((c, i) => '<option value="'+i+'"'+(selected === i ? " selected" : "")+'>'+esc(c)+'</option>').join("")}
        </select></label>` : "";
    const head = group.key === "L" ? ["Sistema"] : ["Modelo o serie", "M"];
    return `<section class="group">
      <section class="groupTitle">${badge(status)}<h3>${esc(title)}</h3>${controls}</section>
      <p>${esc(note)}</p>
      ${table(title, [...head, ...columns], html)}
      <p class="foot">${links(sources)}${rank ? " · "+count+" con dato para esta métrica" : ""}</p></section>`;
  }

  function draw() {
    const limit = Number($("limit").value);
    const top = $("top").checked;
    const groups = data.groups.map((g, i) => [g, i]).filter(([g]) => g.key === section);
    const available = groups.some(([g]) => g.order === "rank" && g.rows.filter(r => r[1] <= limit).length > 10);
    $("topControl").hidden = !available;
    root.querySelectorAll("button[data-section]").forEach(b =>
      b.setAttribute("aria-pressed", String(b.dataset.section === section)));
    $("viewName").textContent = section+" · "+data.tables[section];
    const blocks = groups.map(([g, i]) => renderGroup(g, i, limit, top)).filter(Boolean);
    const pending = ["A", "B", "D", "F", "G"].includes(section);
    const message = pending ? badge(["A","B"].includes(section) ? "Sin puesto local" : "Pendiente local")+" " : "";
    $("notice").innerHTML = blocks.length ? message + "Barras relativas al máximo visible de cada columna. M indica millones de parámetros." :
      "Ningún resultado coincide con el límite. Ampliá el filtro de parámetros.";
    const evolution = section === "I" && blocks.length ? `<nav class="timeline" aria-label="Cronología">
      <a href="../wsp_lab/evolution.html">14 dic · WSP</a>
      <a href="../wsp_lab/s3/index.html">14 dic · Retención</a>
      <a href="../lora_lab/index.html">15 dic · LoRA</a>
      <a href="#ng1">18–19 dic · Destilación y NG1</a>
      <a href="../docs/architecture/index.html">19 dic · SMTR</a></nav>` : "";
    $("protocols").innerHTML = evolution+blocks.join("")+(section === "J" && blocks.length ? deltaTable() : "");
  }

  root.addEventListener("click", e => {
    const button = e.target.closest("button[data-section]");
    if (button) {
      section = button.dataset.section;
      if (section === "A" || section === "B") $("limit").value = section === "A" ? "500" : "1000";
      $("limit").options[0].disabled = section === "A";
      draw();
    }
  });
  root.addEventListener("change", e => {
    const id = e.target.dataset.group;
    if (id != null) views.set(Number(id), Number(e.target.value));
    draw();
    if (id != null) root.querySelector('[data-group="'+id+'"]')?.focus({preventScroll: true});
  });
  draw();
})();
