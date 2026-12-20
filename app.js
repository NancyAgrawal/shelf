// Shelf: a personal read & watch tracker. Data stays in this browser (localStorage).
(() => {
  const KEY = "shelf.v1", TOK = "shelf.tmdb", RELAY = "shelf.relay";
  const relay = () => (localStorage.getItem(RELAY) || "").trim().replace(/\/+$/, "");
  const TYPES = { movie: "Film", series: "Series", book: "Book", youtube: "YouTube", article: "Article" };
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const safeUrl = u => /^https:\/\//.test(u || "") ? u : "";

  let items = load();
  let view = "todo", filter = "all", rtab = "screen", lastQuery = "";

  function load() { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(items)); } catch { alertMsg("Couldn't save on this device."); } }
  function alertMsg(t) { $("grid").insertAdjacentHTML("afterbegin", `<p class="empty">${esc(t)}</p>`); }
  try { navigator.storage?.persist?.(); } catch {}

  // ---------- rendering ----------
  function lists() { return [...new Set(items.map(i => i.list).filter(Boolean))].sort(); }

  function drawViews() {
    const n = k => items.filter(i => k === "all" || (k === "done") === !!i.done).length;
    $("views").innerHTML = [["todo", "Up next"], ["done", "Done"], ["all", "All"]]
      .map(([k, l]) => `<button aria-pressed="${view === k}" data-v="${k}">${l} ${n(k)}</button>`).join("");
  }

  function drawFilters() {
    const f = [["all", "Everything"], ...Object.entries(TYPES), ...lists().map(l => ["list:" + l, "☰ " + l])];
    $("filters").innerHTML = f.map(([k, l]) => `<button aria-pressed="${filter === k}" data-f="${esc(k)}">${esc(l)}</button>`).join("");
  }

  // Posters load straight from TMDB's image server (fast even on Jio) at a size that fits;
  // if that fails, the image retries once through the relay, then falls back to a title card.
  function cover(it, cls = "poster", big = false) {
    let src = safeUrl(it.img);
    if (!src) return `<div class="ph">${esc(it.title)}</div>`;
    let alt = "";
    if (src.startsWith("https://image.tmdb.org/t/p/")) {
      src = src.replace(/\/t\/p\/w\d+\//, big ? "/t/p/w342/" : "/t/p/w185/");
      if (relay()) alt = relay() + "/img/" + src.slice(27);
    } else if (src.startsWith("https://covers.openlibrary.org/")) {
      src = src.replace(/-[SML]\.jpg$/, big ? "-L.jpg" : "-M.jpg");
    } else if (src.startsWith("https://i.ytimg.com/")) {
      src = src.replace(/\/(hq|mq|sd|maxres)?default\.jpg$/, big ? "/hqdefault.jpg" : "/mqdefault.jpg");
    }
    return `<img class="${cls}" src="${esc(src)}" data-alt="${esc(alt)}" data-t="${esc(esc(it.title))}" alt="" loading="lazy" decoding="async" onerror="imgFail(this)">`;
  }
  window.imgFail = el => {
    if (el.dataset.alt) { const a = el.dataset.alt; el.dataset.alt = ""; el.src = a; return; }
    el.outerHTML = '<div class="ph">' + el.dataset.t + "</div>";
  };

  function drawGrid() {
    let v = items.filter(i => view === "all" || (view === "done") === !!i.done);
    if (filter.startsWith("list:")) v = v.filter(i => i.list === filter.slice(5));
    else if (filter !== "all") v = v.filter(i => i.type === filter);
    v.sort((a, b) => view === "done" ? (b.doneAt || 0) - (a.doneAt || 0) : (b.added || 0) - (a.added || 0));
    $("grid").innerHTML = v.length ? v.map(it => `
      <button class="card ${it.done ? "done" : ""}" data-id="${esc(it.id)}">
        ${cover(it)}
        <div class="ct">${esc(it.title)}</div>
        <div class="cm"><span class="badge">${esc(TYPES[it.type] || "")}</span> ${esc(it.year || "")}${it.done && it.rating ? " · " + "★".repeat(it.rating) : ""}</div>
      </button>`).join("")
      : `<p class="empty">${view === "done" ? "Nothing finished yet. Open something and mark it done." : "Nothing here yet. Search above, or paste a YouTube or article link."}</p>`;
  }

  function draw() { drawViews(); drawFilters(); drawGrid(); }

  // ---------- search & add ----------
  const isUrl = s => /^https?:\/\//i.test(s.trim());
  const ytId = u => (u.match(/(?:youtu\.be\/|v=|shorts\/|embed\/|live\/)([\w-]{11})/) || [])[1];

  async function getJSON(url, opts) { const r = await fetch(url, opts); if (!r.ok) throw new Error(r.status); return r.json(); }

  async function fromLink(url) {
    const id = ytId(url);
    if (id) {
      let title = "YouTube video", by = "";
      try { const d = await getJSON("https://noembed.com/embed?url=" + encodeURIComponent("https://www.youtube.com/watch?v=" + id)); title = d.title || title; by = d.author_name || ""; } catch {}
      return { type: "youtube", title, by, img: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`, link: "https://www.youtube.com/watch?v=" + id };
    }
    let d = {};
    try { d = (await getJSON("https://api.microlink.io/?url=" + encodeURIComponent(url))).data || {}; } catch {}
    return { type: "article", title: d.title || new URL(url).hostname, by: d.author || d.publisher || "", img: d.image?.url || "", overview: d.description || "", link: url };
  }

  async function searchScreen(q) {
    const tok = localStorage.getItem(TOK), r = relay(), path = "/3/search/multi?include_adult=false&query=" + encodeURIComponent(q);
    if (!tok && !r) return { note: "Add your relay address or TMDB token in Settings (⚙) to search films and series." };
    const d = r ? await getJSON(r + path)
      : await getJSON("https://api.themoviedb.org" + path, { headers: { Authorization: "Bearer " + tok.trim(), accept: "application/json" } });
    return {
      rows: (d.results || []).filter(r => r.media_type === "movie" || r.media_type === "tv").slice(0, 12).map(r => ({
        type: r.media_type === "tv" ? "series" : "movie",
        title: r.title || r.name, year: (r.release_date || r.first_air_date || "").slice(0, 4),
        img: r.poster_path ? "https://image.tmdb.org/t/p/w342" + r.poster_path : "",
        overview: r.overview || "", link: `https://www.themoviedb.org/${r.media_type}/${r.id}`, src: "tmdb:" + r.media_type + ":" + r.id
      }))
    };
  }

  async function searchBooks(q) {
    const d = await getJSON("https://openlibrary.org/search.json?limit=12&fields=key,title,author_name,first_publish_year,cover_i,number_of_pages_median&q=" + encodeURIComponent(q));
    return {
      rows: (d.docs || []).map(b => ({
        type: "book", title: b.title, by: (b.author_name || []).slice(0, 2).join(", "), year: String(b.first_publish_year || ""),
        img: b.cover_i ? `https://covers.openlibrary.org/b/id/${b.cover_i}-M.jpg` : "",
        pages: b.number_of_pages_median || "", link: "https://openlibrary.org" + b.key, src: "ol:" + b.key
      }))
    };
  }

  let found = [];
  async function runSearch(q) {
    q = q.trim(); lastQuery = q;
    const box = $("results");
    if (!q) { box.hidden = true; return; }
    box.hidden = false;
    if (isUrl(q)) {
      box.innerHTML = `<p class="m">Reading the link…</p>`;
      const it = await fromLink(q).catch(() => ({ type: "article", title: q, link: q }));
      found = [it];
      box.innerHTML = `<h3>From your link</h3><div class="grid">${resultCard(it, 0)}</div><div class="row"><button type="button" id="rclose">Close</button></div>`;
      return;
    }
    box.innerHTML = `<div class="rtabs"><button type="button" data-r="screen" aria-pressed="${rtab === "screen"}">Films & series</button><button type="button" data-r="book" aria-pressed="${rtab === "book"}">Books</button><button type="button" id="rclose">Close</button></div><div class="grid" id="rgrid"><p class="empty">Searching…</p></div>`;
    try {
      const res = rtab === "book" ? await searchBooks(q) : await searchScreen(q);
      if (q !== lastQuery) return;
      found = res.rows || [];
      $("rgrid").innerHTML = res.note ? `<p class="empty">${esc(res.note)}</p>` :
        found.length ? found.map(resultCard).join("") : `<p class="empty">No results. Try the other tab.</p>`;
    } catch (e) {
      $("rgrid").innerHTML = `<p class="empty">${String(e.message) === "401" ? "TMDB token didn't work. Check it in Settings." : "Search failed. Check your connection."}</p>`;
    }
  }

  function resultCard(it, i) {
    const have = items.some(x => (it.src && x.src === it.src) || (it.link && x.link === it.link));
    return `<button type="button" class="card" data-add="${i}">${cover(it)}<div class="ct">${esc(it.title)}</div><div class="cm">${esc([TYPES[it.type], it.year].filter(Boolean).join(" · "))}${have ? " · on shelf" : ""}</div></button>`;
  }

  function addItem(it) {
    const dup = items.find(x => (it.src && x.src === it.src) || (it.link && x.link === it.link));
    if (dup) { openSheet(dup.id); return; }
    const n = { ...it, id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), added: Date.now(), done: false, list: filter.startsWith("list:") ? filter.slice(5) : "" };
    items.push(n); save();
    $("q").value = ""; $("results").hidden = true;
    if (view === "done") view = "todo";
    draw(); openSheet(n.id);
  }

  // ---------- detail sheet ----------
  function pad(n) { return String(n).padStart(2, "0"); }
  function localStamp(d) { return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`; }
  function defaultWhen() { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(20, 0, 0, 0); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T20:00`; }

  function openSheet(id) {
    const it = items.find(i => i.id === id); if (!it) return;
    const dlg = $("sheet");
    const verb = { movie: "Watch", series: "Watch", youtube: "Watch", book: "Read", article: "Read" }[it.type] || "Do";
    dlg.innerHTML = `
      <div class="sh">${cover(it, "poster", true)}<div>
        <h2>${esc(it.title)}</h2>
        <p class="m">${esc([TYPES[it.type], it.by, it.year, it.pages && it.pages + " pages"].filter(Boolean).join(" · "))}</p>
        ${safeUrl(it.link) ? `<a href="${esc(it.link)}" target="_blank" rel="noopener">Open ↗</a>` : ""}
      </div></div>
      ${it.overview ? `<p class="ov">${esc(it.overview)}</p>` : ""}
      <div class="row"><button type="button" class="primary" id="done">${it.done ? "Mark not done" : "Mark done"}</button></div>
      ${it.done ? `<label>Your rating</label><div class="stars row" id="stars">${[1, 2, 3, 4, 5].map(n => `<button type="button" data-s="${n}" class="${(it.rating || 0) >= n ? "on" : ""}" aria-label="${n} stars">★</button>`).join("")}</div>
        <p class="m">Finished ${new Date(it.doneAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}</p>` : ""}
      <label for="lst">List</label>
      <input id="lst" list="lsts" value="${esc(it.list || "")}" placeholder="e.g. Weekend, Gym podcasts, With friends">
      <datalist id="lsts">${lists().map(l => `<option value="${esc(l)}">`).join("")}</datalist>
      <label for="note">Notes</label>
      <textarea id="note" rows="2" placeholder="Why you saved it, who recommended it">${esc(it.note || "")}</textarea>
      ${it.done ? "" : `<h3>Schedule it</h3>
      <div class="row"><input id="when" type="datetime-local" value="${defaultWhen()}" style="flex:2;min-width:180px">
      <select id="dur" style="flex:1;min-width:110px"><option value="30">30 min</option><option value="60" selected>1 hour</option><option value="120">2 hours</option></select></div>
      <div class="row"><button type="button" id="cal">Add to Google Calendar</button></div>`}
      <div class="row end"><button type="button" id="del">Remove</button><button type="button" class="primary" id="close">Close</button></div>`;
    const commit = () => { it.list = $("lst").value.trim(); it.note = $("note").value; save(); draw(); };
    dlg.onclick = e => {
      const b = e.target.closest("button"); if (!b) { if (e.target === dlg) { commit(); dlg.close(); } return; }
      if (b.id === "done") { it.done = !it.done; it.doneAt = it.done ? Date.now() : null; commit(); openSheet(id); }
      else if (b.dataset.s) { it.rating = +b.dataset.s; commit(); openSheet(id); }
      else if (b.id === "cal") {
        const s = new Date($("when").value); if (isNaN(s)) return;
        const e2 = new Date(s.getTime() + (+$("dur").value) * 60000);
        const u = "https://calendar.google.com/calendar/render?action=TEMPLATE&text=" + encodeURIComponent(verb + ": " + it.title) +
          "&dates=" + localStamp(s) + "/" + localStamp(e2) + "&details=" + encodeURIComponent((it.link || "") + (it.note ? "\n" + it.note : ""));
        it.scheduled = s.getTime(); commit();
        window.open(u, "_blank");
      }
      else if (b.id === "del") { items = items.filter(x => x.id !== id); save(); draw(); dlg.close(); }
      else if (b.id === "close") { commit(); dlg.close(); }
    };
    dlg.onclose = commit;
    if (!dlg.open) dlg.showModal();
  }

  // ---------- settings / backup ----------
  $("gear").onclick = () => { $("tok").value = localStorage.getItem(TOK) || ""; $("rly").value = localStorage.getItem(RELAY) || ""; $("smsg").textContent = ""; $("settings").showModal(); };
  $("settings").addEventListener("close", () => {
    const t = $("tok").value.trim(); t ? localStorage.setItem(TOK, t) : localStorage.removeItem(TOK);
    let r = $("rly").value.trim(); if (r && !/^https:\/\//.test(r)) r = "https://" + r;
    r ? localStorage.setItem(RELAY, r) : localStorage.removeItem(RELAY); draw();
  });
  $("exp").onclick = async () => {
    const blob = new Blob([JSON.stringify({ app: "shelf", v: 1, items }, null, 1)], { type: "application/json" });
    const file = new File([blob], `shelf-backup-${new Date().toLocaleDateString("en-CA")}.json`, { type: "application/json" });
    try {
      if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: "Shelf backup" }); }
      else { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = file.name; a.click(); }
      $("smsg").textContent = "Backup ready. Save it to Files or iCloud Drive.";
    } catch { $("smsg").textContent = "Backup cancelled."; }
  };
  $("imp").onclick = () => $("impf").click();
  $("impf").onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const d = JSON.parse(await f.text()); const incoming = Array.isArray(d) ? d : d.items;
      if (!Array.isArray(incoming)) throw 0;
      const ids = new Set(items.map(i => i.id)); let added = 0;
      incoming.forEach(i => { if (i && i.id && i.title && !ids.has(i.id)) { items.push(i); added++; } });
      save(); draw(); $("smsg").textContent = `Imported ${added} item${added === 1 ? "" : "s"}.`;
    } catch { $("smsg").textContent = "That file isn't a Shelf backup."; }
    e.target.value = "";
  };

  // ---------- events ----------
  let t;
  $("q").addEventListener("input", e => { clearTimeout(t); const v = e.target.value; t = setTimeout(() => runSearch(v), isUrl(v) ? 50 : 450); });
  $("f").addEventListener("submit", e => { e.preventDefault(); clearTimeout(t); runSearch($("q").value); $("q").blur(); });
  $("results").addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.id === "rclose") { $("results").hidden = true; $("q").value = ""; }
    else if (b.dataset.r) { rtab = b.dataset.r; runSearch($("q").value); }
    else if (b.dataset.add) addItem(found[+b.dataset.add]);
  });
  $("views").addEventListener("click", e => { const b = e.target.closest("[data-v]"); if (b) { view = b.dataset.v; draw(); } });
  $("filters").addEventListener("click", e => { const b = e.target.closest("[data-f]"); if (b) { filter = b.dataset.f; draw(); } });
  $("grid").addEventListener("click", e => { const b = e.target.closest("[data-id]"); if (b) openSheet(b.dataset.id); });

  // Shortcut / share support: open the app with ?add=<link or title>
  const p = new URLSearchParams(location.search).get("add");
  if (p) { history.replaceState(null, "", location.pathname); $("q").value = p; runSearch(p); }

  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
  draw();
})();
