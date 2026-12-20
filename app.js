// Shelf: a personal read & watch tracker.
// Items live in localStorage ("shelf.v1"); diary photos live in IndexedDB.
(() => {
  const KEY = "shelf.v1", LKEY = "shelf.lists", TKEY = "shelf.topics", TOK = "shelf.tmdb", RELAY = "shelf.relay";
  const TYPES = { movie: "Film", series: "Series", book: "Book", youtube: "YouTube", article: "Article" };
  const VERB = { movie: "Watch", series: "Watch", youtube: "Watch", book: "Read", article: "Read" };
  const SEEN = { movie: "Watched", series: "Watched", youtube: "Watched", book: "Read", article: "Read" };
  const DOING = { movie: "Watching", series: "Watching", youtube: "Watching", book: "Reading", article: "Reading" };
  const PROG = { movie: "e.g. 45 min in", series: "e.g. S2 E4", youtube: "e.g. 12:30", book: "e.g. page 120", article: "e.g. halfway" };
  const MOODS = ["Cosy", "Moved", "Thrilled", "Inspired", "Laughed", "Thoughtful", "Scared", "Meh"];
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const safeUrl = u => /^https:\/\//.test(u || "") ? u : "";
  const relay = () => (localStorage.getItem(RELAY) || "").trim().replace(/\/+$/, "");
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const pad = n => String(n).padStart(2, "0");
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseYmd = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d, 12); };
  const fmtDay = t => new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short" });
  const fmtWhen = t => { const d = new Date(t), now = new Date(), tm = new Date(now); tm.setDate(tm.getDate() + 1);
    const time = d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
    if (ymd(d) === ymd(now)) return "Today " + time; if (ymd(d) === ymd(tm)) return "Tomorrow " + time;
    return d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }) + " " + time; };

  // ---------- data ----------
  let items = migrate(load());
  function load() { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } }
  function migrate(list) {
    return list.map(i => {
      if (i.status) return i;
      const n = { ...i, status: i.done ? "done" : "want", collections: i.list ? [i.list] : [], logs: [] };
      if (i.done) n.logs.push({ id: uid(), date: i.doneAt || i.added || Date.now(), rating: i.rating || 0 });
      delete n.done; delete n.doneAt; delete n.rating; delete n.list;
      return n;
    });
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(items)); } catch { toast("Couldn't save on this device"); } }
  save();
  try { navigator.storage?.persist?.(); } catch {}
  const lastLog = it => (it.logs || []).reduce((a, l) => !a || l.date > a.date ? l : a, null);
  // Lists: names live on items (it.collections); list details (description, order) live in "shelf.lists".
  let lists = (() => { try { return JSON.parse(localStorage.getItem(LKEY)) || []; } catch { return []; } })();
  function saveLists() { try { localStorage.setItem(LKEY, JSON.stringify(lists)); } catch {} }
  function syncLists() { const names = new Set(lists.map(l => l.name)); items.flatMap(i => i.collections || []).forEach(n => { if (!names.has(n)) { lists.push({ name: n, desc: "", created: Date.now() }); names.add(n); } }); saveLists(); }
  syncLists();
  const collections = () => lists.map(l => l.name);
  const listItems = name => items.filter(i => (i.collections || []).includes(name)).sort((a, b) => (a.listAdded?.[name] || a.added) - (b.listAdded?.[name] || b.added));
  function addToList(it, name) {
    name = name.trim().replace(/^#/, ""); if (!name) return;
    if (!lists.some(l => l.name === name)) { lists.push({ name, desc: "", created: Date.now() }); saveLists(); }
    it.collections = it.collections || []; if (!it.collections.includes(name)) { it.collections.push(name); it.listAdded = { ...(it.listAdded || {}), [name]: Date.now() }; }
  }
  // Topics: things you want to know more about. Links live on items (it.topics = [topic ids]).
  let topics = (() => { try { return JSON.parse(localStorage.getItem(TKEY)) || []; } catch { return []; } })();
  function saveTopics() { try { localStorage.setItem(TKEY, JSON.stringify(topics)); } catch {} }
  const topicItems = id => items.filter(i => (i.topics || []).includes(id)).sort((a, b) => (a.topicAdded?.[id] || a.added) - (b.topicAdded?.[id] || b.added));
  function linkTopic(it, id) { it.topics = it.topics || []; if (!it.topics.includes(id)) { it.topics.push(id); it.topicAdded = { ...(it.topicAdded || {}), [id]: Date.now() }; } }
  // status: someday (default, no pressure) → exploring (on Home) → learned (archive). entries: notes jotted on the topic.
  function normTopic(t) {
    if (t.status === "open") t.status = "exploring"; if (t.status === "got") t.status = "learned";
    if (!["someday", "exploring", "learned"].includes(t.status)) t.status = "someday";
    t.entries = t.entries || [];
    if (t.notes && t.notes.trim()) t.entries.unshift({ id: uid(), kind: "note", text: t.notes.trim(), date: t.created || Date.now() });
    delete t.notes; t.updated = t.updated || t.created || Date.now(); return t;
  }
  topics = topics.filter(t => t && t.id && t.q).map(normTopic); saveTopics();
  function newTopic(q, status = "someday") { q = q.trim().replace(/\s+/g, " "); if (!q) return null; const ex = topics.find(t => t.q.toLowerCase() === q.toLowerCase()); if (ex) return ex; const t = { id: uid(), q, status, entries: [], created: Date.now(), updated: Date.now() }; topics.unshift(t); saveTopics(); return t; }
  const touchTopic = t => { if (t) { t.updated = Date.now(); saveTopics(); } };
  const isSource = i => i.type === "article" || i.type === "youtube";
  function topicCounts(t) {
    const its = topicItems(t.id), n = (k, w) => k ? `${k} ${w}${k === 1 ? "" : "s"}` : "";
    const films = its.filter(i => i.type === "movie" || i.type === "series").length, books = its.filter(i => i.type === "book").length;
    const arts = its.filter(i => i.type === "article").length, vids = its.filter(i => i.type === "youtube").length, notes = t.entries.filter(e => e.kind === "note").length;
    return [n(films, "film"), n(books, "book"), n(arts, "article"), n(vids, "video"), n(notes, "note")].filter(Boolean).join(" · ");
  }
  function ago(t) { const d = Math.floor((Date.now() - t) / 864e5); return d <= 0 ? "today" : d === 1 ? "yesterday" : d < 7 ? `${d} days ago` : fmtDay(t); }
  const topicById = id => topics.find(t => t.id === id);
  const find = it => items.find(x => (it.src && x.src === it.src) || (it.link && x.link === it.link) || x.id === it.id);

  // photos (IndexedDB)
  let dbp;
  function idb() {
    return dbp ||= new Promise((res, rej) => { const r = indexedDB.open("shelf", 1); r.onupgradeneeded = () => r.result.createObjectStore("photos"); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  }
  async function putPhoto(id, blob) { const d = await idb(); return new Promise((res, rej) => { const t = d.transaction("photos", "readwrite"); t.objectStore("photos").put(blob, id); t.oncomplete = res; t.onerror = () => rej(t.error); }); }
  async function getPhoto(id) { const d = await idb(); return new Promise(res => { const r = d.transaction("photos").objectStore("photos").get(id); r.onsuccess = () => res(r.result || null); r.onerror = () => res(null); }); }
  async function delPhoto(id) { try { const d = await idb(); d.transaction("photos", "readwrite").objectStore("photos").delete(id); } catch {} }
  async function shrink(file) {
    const img = await createImageBitmap(file); const s = Math.min(1, 1400 / Math.max(img.width, img.height));
    const c = document.createElement("canvas"); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    return new Promise(r => c.toBlob(r, "image/jpeg", .82));
  }
  const photoUrls = {};
  async function photoUrl(id) { if (photoUrls[id]) return photoUrls[id]; const b = await getPhoto(id); return b ? (photoUrls[id] = URL.createObjectURL(b)) : ""; }

  // ---------- network ----------
  async function getJSON(url, opts = {}) { const r = await fetch(url, { ...opts, signal: AbortSignal.timeout?.(12000) }); if (!r.ok) throw new Error(String(r.status)); return r.json(); }
  function tmdb(path) {
    const r = relay(), tok = localStorage.getItem(TOK);
    if (r) return getJSON(r + path);
    if (tok) return getJSON("https://api.themoviedb.org" + path, { headers: { Authorization: "Bearer " + tok.trim(), accept: "application/json" } });
    return Promise.reject(new Error("nokey"));
  }
  const isUrl = s => /^https?:\/\//i.test(s.trim());
  const ytId = u => (u.match(/(?:youtu\.be\/|v=|shorts\/|embed\/|live\/)([\w-]{11})/) || [])[1];

  async function fromLink(url) {
    const id = ytId(url);
    if (id) {
      let title = "YouTube video", by = "";
      try { const d = await getJSON("https://noembed.com/embed?url=" + encodeURIComponent("https://www.youtube.com/watch?v=" + id)); title = d.title || title; by = d.author_name || ""; } catch {}
      return { type: "youtube", title, by, img: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`, link: "https://www.youtube.com/watch?v=" + id, src: "yt:" + id };
    }
    let d = {};
    try { d = (await getJSON("https://api.microlink.io/?url=" + encodeURIComponent(url))).data || {}; } catch {}
    return { type: "article", title: d.title || new URL(url).hostname, by: d.author || d.publisher || "", img: d.image?.url || "", overview: d.description || "", link: url };
  }
  const tmdbRow = r => ({
    type: r.media_type === "tv" ? "series" : "movie", title: r.title || r.name,
    year: (r.release_date || r.first_air_date || "").slice(0, 4),
    img: r.poster_path ? "https://image.tmdb.org/t/p/w342" + r.poster_path : "",
    backdrop: r.backdrop_path ? "https://image.tmdb.org/t/p/w780" + r.backdrop_path : "",
    overview: r.overview || "", link: `https://www.themoviedb.org/${r.media_type}/${r.id}`, src: "tmdb:" + r.media_type + ":" + r.id
  });
  async function searchScreen(q, kind) {
    const d = await tmdb("/3/search/multi?include_adult=false&query=" + encodeURIComponent(q));
    return (d.results || []).filter(r => r.media_type === "movie" || r.media_type === "tv")
      .map(tmdbRow).filter(r => !kind || r.type === kind).slice(0, 18);
  }
  async function searchBooks(q) {
    const d = await getJSON("https://openlibrary.org/search.json?limit=18&fields=key,title,author_name,first_publish_year,cover_i,number_of_pages_median&q=" + encodeURIComponent(q));
    return (d.docs || []).map(b => ({
      type: "book", title: b.title, by: (b.author_name || []).slice(0, 2).join(", "), year: String(b.first_publish_year || ""),
      img: b.cover_i ? `https://covers.openlibrary.org/b/id/${b.cover_i}-L.jpg` : "",
      meta: { pages: b.number_of_pages_median || "" }, link: "https://openlibrary.org" + b.key, src: "ol:" + b.key
    }));
  }
  // Extra details, fetched once when a detail page opens.
  async function enrich(it) {
    if (it.enriched) return false;
    try {
      if (it.src?.startsWith("tmdb:")) {
        const [, mt, id] = it.src.split(":");
        const d = await tmdb(`/3/${mt}/${id}?append_to_response=credits`);
        it.meta = { ...(it.meta || {}), genres: (d.genres || []).map(g => g.name), runtime: d.runtime || (d.episode_run_time || [])[0] || 0,
          seasons: d.number_of_seasons || 0, tagline: d.tagline || "",
          by: mt === "movie" ? (d.credits?.crew || []).filter(c => c.job === "Director").map(c => c.name).slice(0, 2).join(", ") : (d.created_by || []).map(c => c.name).slice(0, 2).join(", "),
          cast: (d.credits?.cast || []).slice(0, 6).map(c => c.name) };
        if (it.meta.by) it.by = it.meta.by;
        if (!it.backdrop && d.backdrop_path) it.backdrop = "https://image.tmdb.org/t/p/w780" + d.backdrop_path;
        if (!it.overview && d.overview) it.overview = d.overview;
      } else if (it.src?.startsWith("ol:")) {
        const d = await getJSON("https://openlibrary.org" + it.src.slice(3) + ".json");
        const desc = typeof d.description === "string" ? d.description : d.description?.value || "";
        it.overview = it.overview || desc.split(/\n\s*\n|-{4,}/)[0].trim();
        it.meta = { ...(it.meta || {}), genres: (d.subjects || []).filter(s => s.length < 24).slice(0, 5) };
      }
      it.enriched = true; return true;
    } catch { return false; }
  }

  // ---------- fuzzy search over your own shelf ----------
  // Forgiving match: ignores case, accents and punctuation, accepts word prefixes,
  // letters in order ("sevrnce"), and small typos ("severence", "frerien").
  const norm = t => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  function edits(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i), pp = null;
    for (let i = 1; i <= a.length; i++) {
      const cur = [i]; let best = i;
      for (let j = 1; j <= b.length; j++) {
        let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (pp && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, pp[j - 2] + 1);
        cur.push(v); best = Math.min(best, v);
      }
      if (best > max) return max + 1; pp = prev; prev = cur;
    }
    return prev[b.length];
  }
  function tokenScore(q, words, hay) {
    if (words.some(w => w === q)) return 10;
    if (words.some(w => w.startsWith(q))) return 8;
    if (hay.includes(q)) return 6;
    const max = q.length <= 3 ? 0 : q.length <= 5 ? 1 : 2;
    if (max && words.some(w => edits(q, w, max) <= max || (w.length > q.length && edits(q, w.slice(0, q.length), max) <= max))) return 4;
    let k = 0; for (const c of hay) if (c === q[k]) k++;
    if (q.length >= 4 && k === q.length) return 2;
    return 0;
  }
  function fuzzy(query, it) {
    const q = norm(query); if (!q) return 1;
    const fields = [[it.title, 3], [(it.collections || []).join(" "), 2], [it.by, 2], [(it.meta?.genres || []).join(" "), 1], [it.note, 1], [TYPES[it.type], 1]];
    let total = 0;
    for (const tok of q.split(" ")) {
      let best = 0;
      for (const [f, w] of fields) { const h = norm(f); if (!h) continue; best = Math.max(best, tokenScore(tok, h.split(" "), h) * w); }
      if (!best) return 0; total += best;
    }
    return total + (norm(it.title).startsWith(q) ? 15 : 0);
  }
  const searchShelf = (q, list = items) => list.map(i => [fuzzy(q, i), i]).filter(([sc]) => sc > 0).sort((a, b) => b[0] - a[0]).map(x => x[1]);

  // ---------- images ----------
  function imgSrc(url, size) {
    let src = safeUrl(url); if (!src) return ["", ""];
    let alt = "";
    if (src.startsWith("https://image.tmdb.org/t/p/")) {
      src = src.replace(/\/t\/p\/(w\d+|original)\//, `/t/p/${size}/`);
      if (relay()) alt = relay() + "/img/" + src.slice(27);
    } else if (src.startsWith("https://covers.openlibrary.org/")) src = src.replace(/-[SML]\.jpg$/, size === "w185" ? "-M.jpg" : "-L.jpg");
    else if (src.startsWith("https://i.ytimg.com/")) src = src.replace(/\/(hq|mq|sd|maxres)?default\.jpg$/, size === "w185" ? "/mqdefault.jpg" : "/hqdefault.jpg");
    return [src, alt];
  }
  function art(it, { size = "w185", cls = "", tag = false, when = "" } = {}) {
    const [src, alt] = imgSrc(it.img, size);
    return `<div class="art ${cls}">
      <div class="fb">${esc(it.title)}</div>
      ${src ? `<img src="${esc(src)}" data-alt="${esc(alt)}" alt="" loading="lazy" decoding="async" onload="this.classList.add('in')" onerror="imgFail(this)">` : ""}
      ${tag ? `<span class="tag">${esc(TYPES[it.type] || "")}</span>` : ""}
      ${when ? `<span class="when">${esc(when)}</span>` : ""}
    </div>`;
  }
  window.imgFail = el => { if (el.dataset.alt) { const a = el.dataset.alt; el.dataset.alt = ""; el.src = a; } else el.remove(); };
  function bgImg(el, url, blur) {
    const [src, alt] = imgSrc(url, "w780"); if (!src) return;
    const im = new Image(); im.decoding = "async";
    im.onload = () => { el.style.backgroundImage = `url("${im.src}")`; el.classList.toggle("blur", !!blur); requestAnimationFrame(() => el.classList.add("in")); };
    im.onerror = () => { if (alt && im.src !== alt) im.src = alt; };
    im.src = src;
  }
  const backdropOf = it => it.backdrop ? [it.backdrop, false] : it.img ? [it.img, true] : ["", false];

  // ---------- tiles ----------
  function tile(it, opts = {}) {
    const l = lastLog(it);
    const sub = opts.sub ?? (opts.prog && it.progress ? esc(it.progress) : it.status === "done" && l ? `${fmtDay(l.date)}${l.rating ? ` · <span class="stars">${"★".repeat(l.rating)}</span>` : ""}` : esc([it.year, it.by].filter(Boolean).join(" · ")));
    const q = opts.quick ? (() => { const on = inTarget(it); return `<button class="quick ${on ? "on" : ""}" data-quick="${esc(it.id)}" aria-label="${on ? "Remove from" : "Add to"} ${esc(targetName())}">${on ? IC.check : IC.plus}</button>`; })() : "";
    const badge = it.fav ? `<span class="flag fav" aria-label="Favourite">${IC.heart}</span>` : it.excited && it.status !== "done" ? `<span class="flag exc" aria-label="Excited">${IC.spark}</span>` : "";
    return `<div class="tile" role="button" tabindex="0" data-open="${esc(it.id)}"><div class="artw">${art(it, { tag: opts.tag, when: opts.when, cls: opts.wide ? "wide" : "" })}${badge}${q}</div><div class="t">${esc(it.title)}</div><div class="s">${sub}</div></div>`;
  }

  // ---------- tabs ----------
  let tab = "home";
  function go(t) {
    if (tab === "search" && t !== "search") { target = ""; pickAll = false; }
    tab = t;
    for (const b of $("tabs").children) b.dataset.tab === t ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current");
    for (const p of document.querySelectorAll(".page")) p.hidden = p.id !== "p-" + t;
    render(); drawTarget(); window.scrollTo(0, 0); unstickSoon();
  }
  // iOS home-screen apps keep the viewport shrunk after the keyboard closes, so the
  // bottom bar floats with a black band under it. Detect that and force a re-measure.
  let maxH = innerHeight;
  addEventListener("resize", () => { if (!isTyping()) maxH = Math.max(maxH, innerHeight); });
  addEventListener("orientationchange", () => { maxH = 0; setTimeout(() => { maxH = innerHeight; }, 400); });
  const isTyping = () => !!document.activeElement?.matches?.("input,textarea,select");
  function unstickViewport() {
    if (isTyping() || innerHeight >= expectedH() - 4) return;
    const y = scrollY, si = $("sheetIn"), sy = si.scrollTop, root = document.documentElement;
    let v = $("vfix"); if (!v) { v = document.createElement("div"); v.id = "vfix"; v.setAttribute("aria-hidden", "true"); document.body.appendChild(v); }
    v.style.display = "none"; root.style.display = "none"; void root.offsetHeight;
    root.style.display = ""; v.style.display = "block"; void v.offsetHeight;
    scrollTo(0, y); si.scrollTop = sy;
  }
  // If iOS still reports a short viewport in the Home Screen app, push the bars down by the missing height.
  const standalone = navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;
  // In the Home Screen app the page should fill the whole screen; anything less means iOS is stuck short.
  function expectedH() { return standalone ? (innerHeight > innerWidth ? Math.max(screen.height, screen.width) : Math.min(screen.height, screen.width)) : maxH; }
  function fixGap() {}
  addEventListener("resize", () => setTimeout(fixGap, 50));
  window.visualViewport?.addEventListener("resize", () => setTimeout(fixGap, 50));
  fixGap();
  const unstickSoon = () => { setTimeout(() => { unstickViewport(); fixGap(); }, 150); setTimeout(() => { unstickViewport(); fixGap(); }, 600); };
  document.addEventListener("focusout", e => { if (e.target.matches?.("input,textarea,select")) unstickSoon(); });
  document.addEventListener("focusin", e => { if (e.target.matches?.("input,textarea,select")) document.documentElement.style.setProperty("--vgap", "0px"); });
  window.visualViewport?.addEventListener("resize", () => { if (!isTyping()) unstickSoon(); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) unstickSoon(); });
  $("tabs").addEventListener("click", e => { const b = e.target.closest("[data-tab]"); if (b) b.dataset.tab === tab ? window.scrollTo({ top: 0, behavior: "smooth" }) : go(b.dataset.tab); });
  function render() { ({ home: renderHome, search: () => {}, library: renderLibrary, stats: renderStats })[tab](); }

  // ---------- home ----------
  const addBtn = () => `<button class="iconbtn addb" data-act="add" aria-label="Add something">${IC.plus}</button>`;
  const gear = `<button class="iconbtn" data-act="settings" aria-label="Settings"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/></svg></button>`;
  function renderHome() {
    const want = items.filter(i => i.status === "want");
    const now = Date.now();
    const sched = want.filter(i => i.scheduled && i.scheduled > now - 3 * 3600e3).sort((a, b) => a.scheduled - b.scheduled);
    const doing = items.filter(i => i.status === "doing").sort((a, b) => (b.started || b.added) - (a.started || a.added));
    const hero = sched[0] || doing[0] || want.slice().sort((a, b) => b.added - a.added)[0];
    const done = items.filter(i => i.status === "done" && lastLog(i)).sort((a, b) => lastLog(b).date - lastLog(a).date);
    const byType = t => want.filter(i => i.type === t).sort((a, b) => b.added - a.added);
    const rail = (title, list, opts = {}) => list.length ? `<div class="shelf"><div class="shelf-h"><h3>${title}</h3>${opts.more ? `<button data-more="${opts.more}">See all</button>` : ""}</div><div class="rail ${opts.wide ? "wide" : ""}">${list.slice(0, 20).map(i => tile(i, { ...opts, when: opts.sched ? fmtWhen(i.scheduled) : "" })).join("")}</div></div>` : "";
    if (!items.length) {
      $("p-home").innerHTML = `<div class="topbar static"><h1>Shelf</h1><div class="tbr">${addBtn()}${gear}</div></div><div class="empty"><h2>Your shelf is empty</h2><p>Find a film, series or book, or paste a YouTube or article link.</p><button class="btn pri" data-act="find">Find something</button></div>`;
      return;
    }
    const [bd, blur] = hero ? backdropOf(hero) : ["", false];
    $("p-home").innerHTML = `
      ${hero ? `<div class="hero"><div class="bd" id="hbd"></div><div class="topbar"><h1>Shelf</h1><div class="tbr">${addBtn()}${gear}</div></div>
        <div class="hero-in"><button data-open="${esc(hero.id)}" class="pst" style="width:108px;flex:none">${art(hero, { size: "w342" })}</button>
          <div class="hero-tx"><div class="eyebrow">${hero.scheduled && hero.scheduled > now - 3 * 3600e3 ? esc(fmtWhen(hero.scheduled)) : hero.status === "doing" ? esc("Currently " + DOING[hero.type].toLowerCase() + (hero.progress ? " · " + hero.progress : "")) : "Up next"}</div><h2>${esc(hero.title)}</h2>
          <div class="meta">${esc([TYPES[hero.type], hero.year, hero.by].filter(Boolean).join(" · "))}</div>
          <div class="row"><button class="btn pri" data-open="${esc(hero.id)}">Details</button><button class="btn ghost" data-seen="${esc(hero.id)}">${SEEN[hero.type]} today</button></div></div></div></div>`
        : `<div class="topbar static"><h1>Shelf</h1><div class="tbr">${addBtn()}${gear}</div></div>`}
      ${rail("In progress", doing, { tag: true, prog: true, more: "doing" })}
      ${rail("Scheduled", sched.slice(hero && sched[0] === hero ? 1 : 0), { sched: true, tag: true })}
      ${rail("Excited for", want.filter(i => i.excited).sort((a, b) => b.added - a.added), { tag: true, more: "excited" })}
      ${listsRail()}
      ${topicsRail()}
      ${rail("Films", byType("movie"), { more: "movie" })}
      ${rail("Series", byType("series"), { more: "series" })}
      ${rail("Books", byType("book"), { more: "book" })}
      ${rail("YouTube", byType("youtube"), { more: "youtube", wide: true })}
      ${rail("Articles", byType("article"), { more: "article", wide: true })}
      ${rail("Recently finished", done.slice(0, 12), { tag: true })}
      ${!want.length && !doing.length ? `<div class="empty"><p>Everything's finished. Find something new.</p><button class="btn pri" data-act="find">Find something</button></div>` : ""}`;
    if (bd) bgImg($("hbd"), bd, blur);
  }

  // ---------- lists ----------
  function listCard(l) {
    const its = listItems(l.name), four = [...its.filter(i => i.img), ...its.filter(i => !i.img)].slice(0, 4);
    return `<button class="lcard" data-list="${esc(l.name)}"><span class="lbadge">${IC.grid}</span>${four.length >= 4 ? `<div class="collage">${four.map(i => art(i)).join("")}</div>` : `<div class="collage one">${four[0] ? art(four[0], { size: "w342" }) : `<div class="art"><div class="fb">${esc(l.name)}</div></div>`}</div>`}
      <div class="t">${esc(l.name)}</div><div class="s">${its.length} ${its.length === 1 ? "title" : "titles"}${its.length ? ` · ${its.filter(i => i.status === "done").length} done` : ""}</div></button>`;
  }
  const newListCard = `<button class="lcard" data-act="newlist"><div class="collage newl"><span>+</span></div><div class="t">New list</div><div class="s">Weekend anime, classics…</div></button>`;
  function listsRail() { return `<div class="shelf"><div class="shelf-h"><h3 class="ih ih-l">${IC.grid}Your lists</h3></div><div class="rail lists">${lists.map(listCard).join("")}${newListCard}</div></div>`; }
  function showList(name) {
    const l = lists.find(x => x.name === name); if (!l) return;
    current = null; openList = name; openTopic = "";
    const its = listItems(name), done = its.filter(i => i.status === "done").length;
    openSheet(`${closeBtn}<div class="d-body" style="padding-top:56px">
      <h2 style="font-size:34px">${esc(l.name)}</h2>
      ${l.desc ? `<p class="mute" style="margin:6px 0 0">${esc(l.desc)}</p>` : ""}
      <p class="small mute" style="margin:8px 0 0">${its.length} ${its.length === 1 ? "title" : "titles"}${its.length ? ` · ${done} done` : ""}</p>
      ${its.length ? `<div class="bar" style="margin-top:10px"><i style="width:${its.length ? done / its.length * 100 : 0}%"></i></div>` : ""}
      <div class="row" style="margin-top:14px"><button class="btn" data-act="editlist">Edit</button><button class="btn ghost" data-act="findfor">${IC.plus} Add titles</button></div>
      </div>
      ${its.length ? `<div class="grid">${its.map(i => tile(i, { tag: true, sub: i.status === "done" ? `<span style="color:var(--acc2)">Done</span>` : i.status === "doing" ? esc(DOING[i.type]) : esc([i.year, i.by].filter(Boolean).join(" · ")) })).join("")}</div>`
        : `<div class="empty"><p>Nothing in this list yet. Open any title and add it to <b>${esc(l.name)}</b>.</p></div>`}`, "list");
  }
  function listForm(name) {
    const l = name ? lists.find(x => x.name === name) : null;
    openSheet(`${closeBtn}<div class="d-body" style="padding-top:56px">
      <h2>${l ? "Edit list" : "New list"}</h2>
      <label class="lbl" for="lname">Name</label><input id="lname" value="${esc(l?.name || "")}" placeholder="Anime to finish in a weekend" maxlength="60">
      <label class="lbl" for="ldesc">Description (optional)</label><textarea id="ldesc" rows="2" placeholder="Short series, under 13 episodes">${esc(l?.desc || "")}</textarea>
      <div class="row" style="margin-top:22px"><button class="btn acc" data-act="savelist" data-old="${esc(l?.name || "")}" style="flex:1">${l ? "Save" : "Create list"}</button></div>
      ${l ? `<div class="row" style="margin-top:22px;justify-content:center"><button class="btn ghost" data-act="dellist" data-old="${esc(l.name)}" style="color:#ff8b75">Delete list</button></div><p class="small mute" style="text-align:center">Deleting a list keeps its titles on your shelf.</p>` : ""}
      </div>`, "listform");
    setTimeout(() => !l && $("lname")?.focus(), 350);
  }
  // ---------- topics ----------
  const TSTAT = [["someday", "Someday"], ["exploring", "Exploring"], ["learned", "Learned"]];
  function topicCard(t) {
    const note = t.entries.find(e => e.kind === "note"), meta = topicCounts(t);
    return `<button class="tcard" data-topic="${esc(t.id)}"><span class="tk">${IC.bulb}Exploring</span><span class="tq">${esc(t.q)}</span>
      ${note ? `<span class="tn">“${esc(note.text)}”</span>` : ""}<span class="tm">${esc(meta || "Nothing added yet")}</span></button>`;
  }
  function topicsRail() {
    const v = topics.filter(t => t.status === "exploring").sort((a, b) => b.updated - a.updated);
    if (!v.length) return "";
    return `<div class="shelf"><div class="shelf-h"><h3 class="ih ih-t">${IC.bulb}Exploring</h3><button data-more="topics">All topics</button></div><div class="rail topics">${v.map(topicCard).join("")}</div></div>`;
  }
  function topicRow(t) {
    const meta = topicCounts(t), when = t.status === "someday" && !meta ? "Added " + fmtDay(t.created) : ago(t.updated);
    return `<button class="trow ${t.status}" data-topic="${esc(t.id)}"><span class="ti">${IC.bulb}</span><span class="tt"><span class="q">${esc(t.q)}</span><span class="m">${esc([meta, when].filter(Boolean).join(" · "))}</span></span>${IC.chev}</button>`;
  }
  let openTopic = "", adding = false, addFrom = false;
  function showTopic(id) {
    const t = topicById(id); if (!t) return;
    current = null; openList = ""; openTopic = id;
    const its = topicItems(id), titles = its.filter(i => !isSource(i));
    const feed = [...t.entries.map(e => ({ d: e.date, html: `<div class="fe"><span class="fi">${IC.note}</span><div class="fb2"><div class="ft">${esc(e.text)}</div><div class="fm">Note · ${esc(ago(e.date))} <button class="x" data-delentry="${esc(e.id)}">Delete</button></div></div></div>` })),
      ...its.filter(isSource).map(i => ({ d: i.topicAdded?.[id] || i.added, html: `<button class="fe src" data-open="${esc(i.id)}"><span class="fi">${IC.link}</span><span class="fb2"><span class="fm">${esc(i.type === "youtube" ? "YouTube" : (() => { try { return new URL(i.link).hostname.replace(/^www\./, ""); } catch { return "Article"; } })())}</span><span class="ft b">${esc(i.title)}</span><span class="fm">${i.status === "done" ? `<span class="rd">${IC.check} ${SEEN[i.type]}</span>` : i.type === "youtube" ? "To watch" : "To read"}</span></span>${i.img ? `<img src="${esc(imgSrc(i.img))}" alt="" loading="lazy" onerror="this.remove()">` : ""}</button>` }))].sort((a, b) => b.d - a.d);
    openSheet(`${closeBtn}<div class="t-hero"></div><div class="d-body tpage" style="padding-top:56px">
      <div class="tk">${IC.bulb}Topic</div>
      <h2 class="tq2">${esc(t.q)}</h2>
      <div class="seg3" role="group" aria-label="Topic status">${TSTAT.map(([k, l]) => `<button data-tstatus="${k}" aria-pressed="${t.status === k}">${l}</button>`).join("")}</div>
      <label class="lbl" for="tadd">Add to this topic</label>
      <div class="tadd"><input id="tadd" placeholder="Paste a link or jot a note" enterkeyhint="done" autocomplete="off"><button class="btn tbtn" data-act="tadd">${adding ? "Adding…" : "Add"}</button></div>
      <div class="d-sec th"><h3>Linked titles${titles.length ? " · " + titles.length : ""}</h3><button data-act="findtopic">${IC.plus} Find titles</button></div>
      </div>
      <div class="rail tlinked">${titles.map(i => tile(i, { tag: true, sub: i.status === "done" ? `<span style="color:var(--acc2)">${SEEN[i.type]}</span>` : "" })).join("")}<button class="addtile" data-act="findtopic" aria-label="Find titles for this topic">${IC.plus}</button></div>
      <div class="d-body" style="padding-top:0">
      <div class="d-sec"><h3>Notes and sources</h3>
        ${feed.length ? `<div class="feed">${feed.map(f => f.html).join("")}</div>` : `<p class="mute small">Jot what you learn, or paste an article or YouTube link above. Links you add are saved to your shelf so you can mark them read.</p>`}
      </div>
      <div class="row" style="margin-top:26px;justify-content:center"><button class="btn ghost" data-act="edittopic">Rename or delete</button></div>
      </div>`, "topic");
  }
  async function addToTopic() {
    const t = topicById(openTopic), el = $("tadd"); if (!t || !el || adding) return;
    const v = el.value.trim(); if (!v) return;
    if (isUrl(v)) {
      adding = true; sin.querySelector('[data-act="tadd"]').textContent = "Adding…";
      const it = await fromLink(v).catch(() => ({ type: "article", title: v, link: v }));
      adding = false;
      const s = ensure(it); if (s.status === "none") s.status = "want"; linkTopic(s, t.id); save(); touchTopic(t);
      toast(s.type === "youtube" ? "Video added" : "Article added");
    } else { t.entries.unshift({ id: uid(), kind: "note", text: v, date: Date.now() }); touchTopic(t); }
    if (t.status === "someday") { t.status = "exploring"; saveTopics(); toast("Moved to Exploring"); }
    if (sheetMode === "topic" && openTopic === t.id) { const st = sin.scrollTop; showTopic(t.id); sin.scrollTop = st; }
  }
  function topicForm(id) {
    const t = id ? topicById(id) : null;
    openSheet(`${closeBtn}<div class="d-body" style="padding-top:56px">
      <h2>${t ? "Rename topic" : "Something you're curious about"}</h2>
      <label class="lbl" for="tq">What do you want to know more about?</label><textarea id="tq" rows="2" maxlength="140" placeholder="How do octopuses think?">${esc(t?.q || "")}</textarea>
      ${t ? "" : `<p class="mute small">It goes to Someday. No pressure, no reminders.</p>`}
      <div class="row" style="margin-top:22px"><button class="btn tacc" data-act="savetopic" data-tid="${esc(t?.id || "")}" style="flex:1">${t ? "Save" : "Save to Someday"}</button></div>
      ${t ? `<div class="row" style="margin-top:22px;justify-content:center"><button class="btn ghost" data-act="deltopic" data-tid="${esc(t.id)}" style="color:#ff8b75">Delete topic</button></div><p class="small mute" style="text-align:center">Deleting a topic keeps its titles and articles on your shelf.</p>` : ""}
      </div>`, "topicform");
    setTimeout(() => !t && $("tq")?.focus(), 350);
  }
  function showAdd() {
    current = null;
    openSheet(`${closeBtn}<div class="d-body" style="padding-top:56px">
      <h2>Add</h2>
      <div class="addopts">
        <button data-act="add-find"><span class="ao n">${IC.film}</span><span><b>Something to watch or read</b><small>Film, series, book, video or article</small></span>${IC.chev}</button>
        <button data-act="add-list"><span class="ao l">${IC.grid}</span><span><b>A new list</b><small>Things to finish as a set</small></span>${IC.chev}</button>
        <button data-act="add-topic"><span class="ao t">${IC.bulb}</span><span><b>Something I'm curious about</b><small>Saved to Someday, no pressure</small></span>${IC.chev}</button>
      </div>
      <label class="lbl" for="quickq">Or just type a question. It goes to Someday.</label>
      <div class="tadd"><input id="quickq" placeholder="How do bees decide where to live?" enterkeyhint="done" autocomplete="off"><button class="btn tbtn" data-act="quickq">Save</button></div>
    </div>`, "add");
  }
  function quickTopic() { const v = ($("quickq")?.value || "").trim(); if (!v) return; newTopic(v); toast("Saved to Someday"); closeSheet(); }
  const back = () => openTopic ? TT + openTopic : openList;

  let openList = "", target = "";
  const TT = "@t:", tTopic = () => target.startsWith(TT) ? topicById(target.slice(3)) : null;
  const targetName = () => { if (target.startsWith(TT)) return tTopic()?.q || "Want to"; return target || "Want to"; };
  let pickAll = false;
  const inTarget = it => { const s = find(it); if (!s || String(s.id).startsWith("tmp-")) return false; if (target.startsWith(TT)) return (s.topics || []).includes(target.slice(3)); return target ? (s.collections || []).includes(target) : s.status === "want" || s.status === "doing"; };
  function quickAdd(it) {
    const on = inTarget(it); const s = ensure(it);
    if (target.startsWith(TT)) {
      const id = target.slice(3);
      if (on) s.topics = s.topics.filter(x => x !== id); else { linkTopic(s, id); if (s.status === "none") s.status = "want"; }
    } else if (target) {
      if (on) { s.collections = s.collections.filter(c => c !== target); } else { addToList(s, target); if (s.status === "none") s.status = "want"; }
    } else s.status = on ? "none" : "want";
    save(); toast(on ? `Removed from ${targetName()}` : `Added to ${targetName()}`);
    clearTimeout(clrT); if (!on) clrT = setTimeout(clearSearch, 700);
    const i = found.findIndex(f => f.id === it.id || (it.src && f.src === it.src)); if (i >= 0) found[i] = s;
    const btn = document.querySelector(`[data-quick="${CSS.escape(it.id)}"]`);
    if (btn) { const tileEl = btn.closest(".tile"); tileEl.dataset.open = s.id; btn.dataset.quick = s.id; const now = inTarget(s); btn.classList.toggle("on", now); btn.innerHTML = now ? IC.check : IC.plus; btn.classList.remove("pop"); void btn.offsetWidth; btn.classList.add("pop"); }
  }
  function showTargetPicker() {
    current = null;
    const row = (k, icon, cls, l) => `<button class="${cls}" data-target="${esc(k)}" aria-pressed="${target === k}"><span class="pi">${icon}</span><span class="pl">${esc(l)}</span><span class="box">${target === k ? IC.check : ""}</span></button>`;
    const ex = topics.filter(t => t.status === "exploring" || target === TT + t.id), rest = topics.filter(t => t.status !== "exploring" && target !== TT + t.id && t.status !== "learned");
    openSheet(`${closeBtn}<div class="d-body" style="padding-top:56px">
      <h2>+ adds to…</h2><p class="mute small" style="margin:6px 0 4px">Goes back to Want to when you leave Find.</p>
      <h4 class="ph">Your shelf</h4><div class="lchk pick">${row("", IC.film, "", "Want to")}</div>
      <h4 class="ph">Lists</h4><div class="lchk pick">${lists.map(l => row(l.name, IC.grid, "pl-l", l.name)).join("")}</div>
      <div class="tagin" style="margin-top:6px"><input id="newtarget" placeholder="New list…" enterkeyhint="done"><button class="btn" data-act="newtarget" style="min-height:36px">Create</button></div>
      ${topics.length ? `<h4 class="ph">Topics you're exploring</h4><div class="lchk pick">${ex.map(t => row(TT + t.id, IC.bulb, "pl-t", t.q)).join("") || `<p class="mute small">None yet.</p>`}
        ${rest.length ? (pickAll ? rest.map(t => row(TT + t.id, IC.bulb, "pl-t", t.q)).join("") : `<button class="more-t" data-act="pickall">Someday topics (${rest.length})</button>`) : ""}</div>` : ""}
    </div>`, "target");
  }

  // ---------- search ----------
  let skind = "all", lastQ = "", found = [], stimer, shownKey = "";
  const SK = [["all", "All"], ["movie", "Films"], ["series", "Series"], ["book", "Books"]];
  function drawSPills() { $("spills").innerHTML = SK.map(([k, l]) => `<button class="pill" aria-pressed="${skind === k}" data-sk="${k}">${l}</button>`).join(""); }
  drawSPills();
  function drawTarget() { const el = $("target"); if (!el) return; const tp = target.startsWith(TT) && tTopic(); el.innerHTML = `<button class="target ${tp ? "set-t" : target ? "set" : ""}" data-act="target"><span class="mute">+ adds to</span> ${tp ? IC.bulb : target ? IC.grid : ""}<b>${esc(targetName())}</b> <svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg></button>`; }
  function skeleton(n = 9) { return `<div class="grid">${Array.from({ length: n }, () => `<div><div class="art skel"></div><div class="skel" style="height:12px;border-radius:6px;margin-top:8px;width:80%"></div></div>`).join("")}</div>`; }
  async function runSearch(q) {
    q = q.trim();
    const key = skind + "|" + q;
    if (q && key === shownKey) return; // same results already on screen: leave them tappable
    lastQ = q;
    const box = $("sres");
    if (!q) { shownKey = ""; box.innerHTML = searchHint(); return; }
    // Keep current results visible (dimmed) while new ones load, instead of blanking the screen.
    if (box.querySelector(".tile")) box.classList.add("loading"); else box.innerHTML = skeleton(isUrl(q) ? 1 : 9);
    let rows = [], note = "";
    if (isUrl(q)) rows = [await fromLink(q).catch(() => ({ type: "article", title: q, link: q }))];
    else {
      const jobs = [];
      if (skind !== "book") jobs.push(searchScreen(q, skind === "all" ? "" : skind).catch(e => { note = e.message === "nokey" ? "Add your relay address in Settings to search films and series." : "Film and series search didn't respond."; return []; }));
      if (skind === "all" || skind === "book") jobs.push(searchBooks(q).catch(() => []));
      const res = await Promise.all(jobs);
      if (skind === "all" && res.length === 2) { const [a, b] = res; for (let i = 0; i < Math.max(a.length, b.length); i++) { if (a[i]) rows.push(a[i]); if (b[i] && i < 8) rows.push(b[i]); } }
      else rows = res.flat();
    }
    if (q !== lastQ) return;
    shownKey = key; box.classList.remove("loading");
    found = rows.map(r => { const have = find(r); return have || { ...r, id: "tmp-" + uid() }; });
    const mine = isUrl(q) ? [] : searchShelf(q).slice(0, 12);
    const mineIds = new Set(mine.map(i => i.id)); found = found.filter(f => !mineIds.has(f.id)); found.push(...mine.filter(m => !found.includes(m)));
    const mineHtml = mine.length ? `<div class="shelf" style="margin-top:4px"><div class="shelf-h"><h3>On your shelf</h3><span class="mute small">${mine.length}</span></div><div class="rail">${mine.map(i => tile(i, { tag: true, quick: true })).join("")}</div></div>` : "";
    const remote = found.filter(f => !mineIds.has(f.id));
    const everyH = mine.length && remote.length ? `<div class="shelf-h" style="margin-top:18px"><h3>Everywhere</h3></div>` : "";
    box.innerHTML = (note ? `<p class="wrap mute small">${esc(note)}</p>` : "") + mineHtml + everyH + (remote.length ? `<div class="grid">${remote.map(r => tile(r, { tag: true, quick: true, sub: esc([r.year, r.by].filter(Boolean).join(" · ")) + (find(r) ? ` · <span style="color:var(--acc2)">On shelf</span>` : "") })).join("")}</div>` : mine.length ? "" : emptyState("Nothing found", "Try another spelling, or another pill."));
  }
  try { localStorage.removeItem("shelf.recent"); } catch {}
  const searchHint = () => `<div class="hint"><h2>Find anything</h2><p>Films, series and books, or paste a YouTube or article link. Tap + to add, or tap a title to see its details.</p></div>`;
  $("sres").innerHTML = searchHint();
  const syncQx = () => { $("qx").hidden = !$("q").value; };
  $("qx").addEventListener("pointerdown", e => e.preventDefault()); // keep the keyboard open
  // After adding something found in search, start fresh: clear the box and results.
  let addedInSearch = false, clrT;
  function clearSearch() { clearTimeout(stimer); $("q").value = ""; syncQx(); lastQ = ""; shownKey = ""; found = []; $("sres").classList.remove("loading"); $("sres").innerHTML = searchHint(); addedInSearch = false; }
  $("qx").addEventListener("click", () => { clearTimeout(stimer); $("q").value = ""; syncQx(); lastQ = ""; shownKey = ""; found = []; $("sres").classList.remove("loading"); $("sres").innerHTML = searchHint(); $("q").focus(); });
  $("q").addEventListener("input", syncQx);
  $("q").addEventListener("input", e => { clearTimeout(stimer); const v = e.target.value; stimer = setTimeout(() => runSearch(v), isUrl(v) ? 50 : 380); });
  $("sform").addEventListener("submit", e => { e.preventDefault(); clearTimeout(stimer); runSearch($("q").value); $("q").blur(); });
  $("spills").addEventListener("click", e => { const b = e.target.closest("[data-sk]"); if (!b) return; skind = b.dataset.sk; drawSPills(); runSearch($("q").value); });
  // Close the keyboard as soon as you touch the results, so the first tap lands on what you see.
  $("sres").addEventListener("touchstart", () => { if (document.activeElement === $("q")) $("q").blur(); }, { passive: true });

  // ---------- library ----------
  let lstatus = "want", ltype = "all", lflag = "", lq = "", ltab = "titles", showLearned = false, someAll = false, lsOpen = false, lfOpen = false;
  const LT = [["all", "All"], ["movie", "Films"], ["series", "Series"], ["book", "Books"], ["youtube", "YouTube"], ["article", "Articles"]];
  function libTabs() { return `<div class="seg3 ltabs" role="tablist">${[["titles", IC.film, "Titles"], ["lists", IC.grid, "Lists"], ["topics", IC.bulb, "Topics"]].map(([k, i, l]) => `<button role="tab" data-ltab="${k}" aria-selected="${ltab === k}" aria-pressed="${ltab === k}">${i}${l}</button>`).join("")}</div>`; }
  const libHead = ph => `<div class="ph-head"><div class="lh"><h1>Library</h1><button class="iconbtn sbtn" data-act="lsopen" aria-label="Search" aria-expanded="${lsOpen || !!lq}">${IC.search}</button></div>${libTabs()}${lsOpen || lq ? lsearch(ph) : ""}`;
  const lsearch = ph => `<div class="lsearch">${IC.search}<input id="lq" type="search" value="${esc(lq)}" placeholder="${ph}" autocomplete="off" autocapitalize="off"><button type="button" class="clr" id="lqx" aria-label="Clear search"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="m9 9 6 6M15 9l-6 6"/></svg></button></div>`;
  function renderLibrary() {
    if (ltab === "lists") return renderLibLists();
    if (ltab === "topics") return renderLibTopics();
    let v = items.filter(i => lstatus === "all" ? i.status !== "none" || (i.collections || []).length || (i.topics || []).length : i.status === lstatus);
    if (ltype !== "all") v = v.filter(i => i.type === ltype);
    if (lflag) v = v.filter(i => i[lflag]);
    v.sort((a, b) => lstatus === "done" ? (lastLog(b)?.date || 0) - (lastLog(a)?.date || 0) : (b.started || b.added) - (a.started || a.added));
    if (lq.trim()) v = searchShelf(lq, v);
    const kind = (LT.find(x => x[0] === ltype) || LT[0])[1].toLowerCase();
    const emptyMsg = { want: ["Nothing saved yet", "Titles you mark Want to show up here."], doing: ["Nothing in progress", "Start something and it shows up here, with where you're up to."], done: ["Nothing finished yet", "Log something as finished and it lands here."], all: ["Your library is empty", "Find a film, series or book to get started."] }[lstatus];
    const base = items.filter(i => (ltype === "all" || i.type === ltype) && (!lflag || i[lflag]));
    const cnt = k => base.filter(i => k === "all" ? i.status !== "none" || (i.collections || []).length || (i.topics || []).length : i.status === k).length;
    const nf = (ltype !== "all") + !!lflag;
    $("p-library").innerHTML = `
      ${libHead("Search titles")}
        <div class="lrow"><div class="lchips">${[["want", "Want to"], ["doing", "In progress"], ["done", "Finished"], ["all", "All"]].map(([k, l]) => `<button class="pill" aria-pressed="${lstatus === k}" data-ls="${k}">${l}${lstatus === k ? `<span class="n">${cnt(k)}</span>` : ""}</button>`).join("")}</div><button class="pill fbtn" data-act="lfilter" aria-pressed="${lfOpen || nf > 0}" aria-expanded="${lfOpen}" aria-label="Filters">${IC.sliders}${nf ? `<span class="n">${nf}</span>` : ""}</button></div></div>
        ${lfOpen ? `<div class="lfrow">${LT.slice(1).map(([k, l]) => `<button class="pill" aria-pressed="${ltype === k}" data-flt="${k}">${l}</button>`).join("")}<span class="sep"></span>${[["excited", IC.spark + " Excited"], ["fav", IC.heart + " Favourites"]].map(([k, l]) => `<button class="pill flagp" aria-pressed="${lflag === k}" data-flf="${k}">${l}</button>`).join("")}${nf ? `<button class="lnk" data-act="lclear">Clear</button>` : ""}</div>` : ""}
      </div>
      <div class="shelf lshelf">${nf && !lfOpen ? `<p class="fsum">${esc([ltype !== "all" ? (LT.find(x => x[0] === ltype) || LT[0])[1] : "", lflag === "fav" ? "Favourites" : lflag === "excited" ? "Excited" : ""].filter(Boolean).join(" · "))} <button data-act="lclear">Clear</button></p>` : ""}
      ${v.length ? `<div class="grid lgrid3">${v.map(i => tile(i, { tag: ltype === "all", prog: lstatus === "doing" })).join("")}</div>` : (lq.trim() ? emptyState("No matches", lstatus === "all" ? "Nothing on your shelf matches that." : "Try the All tab, or search in Find.") : lflag ? emptyState(lflag === "fav" ? "No favourites here" : "Nothing marked excited", lflag === "fav" ? "Tap Favourite on a title you loved." : "Tap Excited on a title you can't wait for.") : emptyState(emptyMsg[0], ltype === "all" ? emptyMsg[1] : `No ${kind} here yet.`))}</div>`;
  }
  function showLibFilter() {
    current = null;
    openSheet(`${closeBtn}<div class="d-body" style="padding-top:56px">
      <h2>Filter</h2>
      <h4 class="ph">Type</h4><div class="fpills">${LT.map(([k, l]) => `<button class="pill" aria-pressed="${ltype === k}" data-flt="${k}">${l}</button>`).join("")}</div>
      <h4 class="ph">Only show</h4><div class="fpills">${[["excited", IC.spark + " Excited"], ["fav", IC.heart + " Favourites"]].map(([k, l]) => `<button class="pill flagp" aria-pressed="${lflag === k}" data-flf="${k}">${l}</button>`).join("")}</div>
      <div class="row" style="margin-top:26px"><button class="btn" data-act="fclear" style="flex:1">Clear</button><button class="btn pri" data-act="fdone" style="flex:1">Done</button></div>
    </div>`, "lfilter");
  }
  function renderLibLists() {
    const q = lq.trim(), v = q ? lists.filter(l => fuzzy(q, { title: l.name, by: l.desc || "" }) > 0 || l.name.toLowerCase().includes(q.toLowerCase())) : lists;
    $("p-library").innerHTML = `${libHead("Search lists")}</div>
      <div class="lgrid">${v.map(listCard).join("")}${q ? "" : newListCard}</div>
      ${q && !v.length ? emptyState("No lists match", "Try another word.") : ""}`;
  }
  function renderLibTopics() {
    const q = lq.trim().toLowerCase();
    const m = t => !q || t.q.toLowerCase().includes(q) || fuzzy(q, { title: t.q, by: "" }) > 0 || t.entries.some(e => (e.text || "").toLowerCase().includes(q));
    const by = st => topics.filter(t => t.status === st && m(t));
    const ex = by("exploring").sort((a, b) => b.updated - a.updated), sd = by("someday").sort((a, b) => b.created - a.created), ln = by("learned").sort((a, b) => b.updated - a.updated);
    const grp = (title, n, body, extra = "") => `<div class="tgrp"><div class="tgh"><h3>${title} · ${n}</h3>${extra}</div>${body}</div>`;
    const sdShown = q || someAll ? sd : sd.slice(0, 6);
    $("p-library").innerHTML = `${libHead("Search topics and notes")}</div>
      <div class="wrap tlist">
      ${!topics.length ? `<div class="empty"><h2>Nothing yet</h2><p>Questions you're curious about live here. Add them now, come back whenever.</p><button class="btn tacc" data-act="add-topic">Add a topic</button></div>` : `
      <button class="newtopic" data-act="add-topic">${IC.plus} Something you're curious about</button>
      ${ex.length ? grp("Exploring", ex.length, ex.map(topicRow).join("")) : ""}
      ${sd.length ? grp("Someday", sd.length, sdShown.map(topicRow).join("") + (sdShown.length < sd.length ? `<button class="more-t" data-act="someall">Show ${sd.length - sdShown.length} more</button>` : ""), `<span class="mute small">Newest first</span>`) : ""}
      ${ln.length ? `<button class="learned" data-act="learned" aria-expanded="${showLearned || !!q}">${IC.check}<b>Learned · ${ln.length}</b>${IC.chev}</button>${showLearned || q ? ln.map(topicRow).join("") : ""}` : ""}
      ${q && !ex.length && !sd.length && !ln.length ? emptyState("No topics match", "Try another word.") : ""}`}
      </div>`;
  }
  $("p-library").addEventListener("click", e => {
    const tb = e.target.closest("[data-ltab]"); if (tb) { if (ltab !== tb.dataset.ltab) { ltab = tb.dataset.ltab; lq = ""; renderLibrary(); window.scrollTo(0, 0); } return; }
    const ab = e.target.closest("[data-act]");
    if (ab && ab.dataset.act === "someall") { someAll = true; renderLibrary(); return; }
    if (ab && ab.dataset.act === "lsopen") { lsOpen = !(lsOpen || lq); if (!lsOpen) lq = ""; renderLibrary(); if (lsOpen) $("lq")?.focus(); return; }
    if (ab && ab.dataset.act === "lfilter") { lfOpen = !lfOpen; renderLibrary(); return; }
    const fl = e.target.closest("[data-flt],[data-flf]");
    if (fl) { if (fl.dataset.flt) ltype = ltype === fl.dataset.flt ? "all" : fl.dataset.flt; else lflag = lflag === fl.dataset.flf ? "" : fl.dataset.flf; const x = $("p-library").querySelector(".lfrow")?.scrollLeft || 0; renderLibrary(); const r2 = $("p-library").querySelector(".lfrow"); if (r2) r2.scrollLeft = x; return; }
    if (ab && ab.dataset.act === "lclear") { ltype = "all"; lflag = ""; renderLibrary(); return; }
    if (ab && ab.dataset.act === "learned") { showLearned = !showLearned; renderLibrary(); return; }
    const b = e.target.closest("[data-ls],[data-lt],[data-lf]"); if (!b) return;
    if (b.dataset.ls) lstatus = b.dataset.ls; else if (b.dataset.lf) lflag = lflag === b.dataset.lf ? "" : b.dataset.lf; else ltype = b.dataset.lt;
    renderLibrary();
  });
  // Library search: filter as you type without losing the cursor.
  let lqt;
  $("p-library").addEventListener("input", e => {
    if (e.target.id !== "lq") return; lq = e.target.value; clearTimeout(lqt);
    lqt = setTimeout(() => { const pos = e.target.selectionStart; renderLibrary(); const el = $("lq"); el.focus({ preventScroll: true }); try { el.setSelectionRange(pos, pos); } catch {} }, 120);
  });
  $("p-library").addEventListener("pointerdown", e => { if (e.target.closest("#lqx")) e.preventDefault(); });
  $("p-library").addEventListener("click", e => {
    if (!e.target.closest("#lqx")) return; clearTimeout(lqt); if (!lq) { lsOpen = false; renderLibrary(); return; } lq = ""; renderLibrary(); $("lq").focus({ preventScroll: true });
  });
  function emptyState(title, text, btn = "") { return `<div class="empty"><h2>${esc(title)}</h2><p>${esc(text)}</p>${btn}</div>`; }

  // ---------- stats ----------
  let syear = new Date().getFullYear();
  function renderStats() {
    const logs = items.flatMap(i => (i.logs || []).map(l => ({ ...l, it: i })));
    const now = new Date(), mStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    const month = logs.filter(l => l.date >= mStart).sort((a, b) => b.date - a.date);
    const years = [...new Set(logs.map(l => new Date(l.date).getFullYear()).concat(now.getFullYear()))].sort((a, b) => b - a);
    const yl = logs.filter(l => new Date(l.date).getFullYear() === syear);
    const per = Array(12).fill(0); yl.forEach(l => per[new Date(l.date).getMonth()]++);
    const max = Math.max(1, ...per);
    const cnt = t => yl.filter(l => l.it.type === t).length;
    const mins = yl.reduce((s, l) => s + (l.it.type === "movie" ? (l.it.meta?.runtime || 0) : 0), 0);
    const genres = {}; yl.forEach(l => (l.it.meta?.genres || []).forEach(g => genres[g] = (genres[g] || 0) + 1));
    const topG = Object.entries(genres).sort((a, b) => b[1] - a[1]).slice(0, 5);
    const top = yl.filter(l => l.rating >= 4).sort((a, b) => b.rating - a.rating || b.date - a.date);
    const seenTop = new Set(); const topItems = top.filter(l => !seenTop.has(l.it.id) && seenTop.add(l.it.id)).slice(0, 10).map(l => l.it);
    const moodC = {}; yl.forEach(l => l.mood && (moodC[l.mood] = (moodC[l.mood] || 0) + 1));
    const topMood = Object.entries(moodC).sort((a, b) => b[1] - a[1])[0];
    const M = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];
    $("p-stats").innerHTML = `
      <div class="ph-head"><h1>Stats</h1></div>
      <div class="shelf" style="margin-top:4px"><div class="shelf-h"><h3>${now.toLocaleDateString(undefined, { month: "long" })}</h3><span class="mute small">${month.length} finished</span></div>
        ${month.length ? `<div class="rail">${month.map(l => tile(l.it, { tag: true, sub: fmtDay(l.date) + (l.rating ? ` · <span class="stars">${"★".repeat(l.rating)}</span>` : "") })).join("")}</div>` : `<p class="wrap mute">Nothing logged this month yet. When you finish something, tap "${SEEN.movie} today".</p>`}
      </div>
      <div class="shelf"><div class="shelf-h"><h3>Year in review</h3></div>
        <div class="yr">${years.map(y => `<button class="pill" aria-pressed="${y === syear}" data-yr="${y}">${y}</button>`).join("")}</div>
        <div class="wrap" style="margin-bottom:14px"><span class="big">${yl.length}</span> <span class="mute">${yl.length === 1 ? "thing" : "things"} finished in ${syear}</span></div>
        <div class="bars">${per.map((n, i) => `<div><i class="${syear === now.getFullYear() && i === now.getMonth() ? "now" : n ? "on" : ""}" style="height:${Math.max(4, n / max * 100)}%"></i>${M[i]}</div>`).join("")}</div>
        <div class="statgrid" style="margin-top:18px">
          ${[["movie", "films"], ["series", "series"], ["book", "books"], ["youtube", "videos"], ["article", "articles"]].map(([t, l]) => `<div class="stat"><div class="n">${cnt(t)}</div><div class="l">${l}</div></div>`).join("")}
          ${mins ? `<div class="stat"><div class="n">${Math.round(mins / 60)}</div><div class="l">hours of films</div></div>` : ""}
          ${topMood ? `<div class="stat"><div class="n" style="font-size:30px;line-height:1.3">${esc(topMood[0])}</div><div class="l">most common mood</div></div>` : ""}
        </div>
        ${topG.length ? `<div class="wrap d-sec"><h3>Favourite genres</h3><div class="chips">${topG.map(([g, n]) => `<span class="chip">${esc(g)} · ${n}</span>`).join("")}</div></div>` : ""}
      </div>
      ${items.some(i => i.fav) ? `<div class="shelf"><div class="shelf-h"><h3>Favourites</h3><span class="mute small">${items.filter(i => i.fav).length}</span></div><div class="rail">${items.filter(i => i.fav).map(i => tile(i)).join("")}</div></div>` : ""}
      ${topItems.length ? `<div class="shelf"><div class="shelf-h"><h3>Loved this year</h3></div><div class="rail">${topItems.map(i => tile(i)).join("")}</div></div>` : ""}
      <div style="height:20px"></div>`;
  }
  $("p-stats").addEventListener("click", e => { const b = e.target.closest("[data-yr]"); if (b) { syear = +b.dataset.yr; renderStats(); } });

  // ---------- sheet ----------
  const sheet = $("sheet"), sin = $("sheetIn"), scrim = $("scrim");
  let current = null, sheetMode = "", returnTo = "";
  function openSheet(html, mode) {
    sheetMode = mode; sin.innerHTML = html; sin.scrollTop = 0;
    document.body.style.overflow = "hidden";
    scrim.classList.add("on"); requestAnimationFrame(() => sheet.classList.add("on"));
  }
  function closeSheet() {
    sheet.classList.remove("on"); scrim.classList.remove("on"); document.body.style.overflow = "";
    if (tab === "search" && addedInSearch) clearSearch();
    current = null; sheetMode = ""; returnTo = ""; addFrom = false; openList = ""; openTopic = ""; render(); drawTarget();
    if (tab === "search" && found.length && $("q").value.trim()) $("sres").querySelectorAll("[data-quick]").forEach(b => { const it = items.find(i => i.id === b.dataset.quick) || found.find(i => i.id === b.dataset.quick); if (it) { const on = inTarget(it); b.classList.toggle("on", on); b.innerHTML = on ? IC.check : IC.plus; } });
  }
  scrim.onclick = () => { if (Date.now() - tapAt > 450) closeSheet(); }; // ignore the click that follows a tap-to-open
  addEventListener("keydown", e => { if (e.key === "Escape" && sheet.classList.contains("on")) closeSheet(); });
  // swipe down to close when scrolled to the top
  let sy = null, dy = 0;
  sheet.addEventListener("touchstart", e => { if (sin.scrollTop <= 0) { sy = e.touches[0].clientY; dy = 0; } }, { passive: true });
  sheet.addEventListener("touchmove", e => { if (sy === null) return; dy = e.touches[0].clientY - sy; if (dy > 0) { sheet.classList.add("drag"); sheet.style.transform = `translateY(${dy}px)`; } }, { passive: true });
  sheet.addEventListener("touchend", () => { if (sy === null) return; sheet.classList.remove("drag"); sheet.style.transform = ""; if (dy > 110) closeSheet(); sy = null; });

  const closeBtn = `<div class="grab"></div><button class="iconbtn close" data-act="close" aria-label="Close"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>`;
  const IC = {
    plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>', check: '<svg viewBox="0 0 24 24"><path d="m5 12 5 5L20 7"/></svg>',
    cal: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
    heart: '<svg viewBox="0 0 24 24"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg>',
    spark: '<svg viewBox="0 0 24 24"><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 15l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z"/></svg>',
    search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>',
    bulb: '<svg class="ic" viewBox="0 0 24 24"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.8.8 1.3 1.7 1.5 2.5h5c.2-.8.7-1.7 1.5-2.5A6 6 0 0 0 12 3z"/></svg>',
    grid: '<svg class="ic" viewBox="0 0 24 24"><rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/></svg>',
    film: '<svg class="ic" viewBox="0 0 24 24"><rect x="6" y="3" width="12" height="18" rx="2"/><path d="M9 7h6"/></svg>',
    link: '<svg class="ic" viewBox="0 0 24 24"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>',
    note: '<svg class="ic" viewBox="0 0 24 24"><path d="M5 4h14v12l-4 4H5z"/><path d="M9 9h6M9 13h4"/></svg>',
    bookmark: '<svg class="ic" viewBox="0 0 24 24"><path d="M6 3h12v18l-6-4-6 4z"/></svg>',
    play: '<svg class="ic" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="m10 8.5 5 3.5-5 3.5z"/></svg>',
    bookopen: '<svg class="ic" viewBox="0 0 24 24"><path d="M3 5h6a3 3 0 0 1 3 3v12a2 2 0 0 0-2-2H3zM21 5h-6a3 3 0 0 0-3 3v12a2 2 0 0 1 2-2h7z"/></svg>',
    checkc: '<svg class="ic" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></svg>',
    sliders: '<svg class="ic" viewBox="0 0 24 24"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg>',
    chev: '<svg class="ic chev" viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg>', ext: '<svg viewBox="0 0 24 24"><path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/></svg>'
  };

  function detail(it) {
    current = it;
    const onShelf = !!find(it) && !String(it.id).startsWith("tmp-");
    const m = it.meta || {};
    const facts = [TYPES[it.type], it.year, m.runtime && it.type === "movie" ? `${Math.floor(m.runtime / 60)}h ${m.runtime % 60}m` : "", m.seasons ? `${m.seasons} season${m.seasons > 1 ? "s" : ""}` : "", m.pages ? `${m.pages} pages` : ""].filter(Boolean);
    const logs = (it.logs || []).slice().sort((a, b) => b.date - a.date);
    const future = it.scheduled && it.scheduled > Date.now() - 3 * 3600e3;

    return `${closeBtn}
      <div class="d-hero"><div class="bd" id="dbd"></div></div>
      <div class="d-top">${art(it, { size: "w342" })}<div><h2>${esc(it.title)}</h2><div class="d-meta">${esc(facts.join(" · "))}</div>${it.by ? `<div class="d-meta">${esc(it.by)}</div>` : ""}${(it.collections || []).length || (it.topics || []).filter(topicById).length ? `<div class="chips" style="margin-top:8px">${(it.collections || []).map(c => `<button class="chip inlist" data-golist="${esc(c)}">${IC.grid}${esc(c)}</button>`).join("")}${(it.topics || []).map(topicById).filter(Boolean).map(t => `<button class="chip intopic" data-gotopic="${esc(t.id)}">${IC.bulb}${esc(t.q)}</button>`).join("")}</div>` : ""}</div></div>
      <div class="d-body">
        <div class="status" role="group" aria-label="Status">
          ${[["want", "Want to", IC.bookmark], ["doing", DOING[it.type], VERB[it.type] === "Read" ? IC.bookopen : IC.play], ["done", SEEN[it.type], IC.checkc]].map(([k, l, i]) => `<button data-status="${k}" aria-pressed="${onShelf && it.status === k}">${i}${esc(l)}</button>`).join("")}
        </div>
        <div class="flags">
          ${it.status !== "done" ? `<button data-flag="excited" aria-pressed="${!!(onShelf && it.excited)}">${IC.spark} Excited to ${VERB[it.type].toLowerCase()}</button>` : ""}
          <button data-flag="fav" aria-pressed="${!!(onShelf && it.fav)}">${IC.heart} Favourite</button>
        </div>
        ${onShelf && it.status === "doing" ? `<div class="row" style="margin-top:10px"><input id="prog" value="${esc(it.progress || "")}" placeholder="Where you're up to, ${esc(PROG[it.type])}" style="flex:1" enterkeyhint="done"></div>` : ""}
        ${m.tagline ? `<p style="margin-top:18px;font:italic 400 20px/1.25 var(--serif);color:var(--ink)">${esc(m.tagline)}</p>` : ""}
        ${it.overview ? `<p style="margin-top:14px">${esc(it.overview)}</p>` : `<p id="ovload" class="mute small" style="margin-top:14px">${it.enriched || !it.src ? "" : "Loading details…"}</p>`}
        ${(m.genres || []).length ? `<div class="chips">${m.genres.map(g => `<span class="chip">${esc(g)}</span>`).join("")}</div>` : ""}
        ${(m.cast || []).length ? `<p class="small mute" style="margin-top:12px">With ${esc(m.cast.join(", "))}</p>` : ""}
        ${safeUrl(it.link) ? `<p style="margin-top:8px"><a href="${esc(it.link)}" target="_blank" rel="noopener">${it.type === "youtube" ? "Open in YouTube" : it.type === "article" ? "Open article" : "More info"} ↗</a></p>` : ""}

        <div class="d-sec"><h3>Schedule</h3>
          ${future ? `<p style="margin:0 0 10px">${IC.cal.replace("<svg", '<svg style="width:16px;height:16px;vertical-align:-3px;fill:none;stroke:currentColor;stroke-width:2"')} ${esc(fmtWhen(it.scheduled))} <button class="mute small" data-act="unsched" style="margin-left:8px;min-height:32px">Clear</button></p>` : ""}
          <div class="row"><input id="when" type="datetime-local" value="${defaultWhen(it)}" style="flex:2;min-width:190px"><select id="dur" style="flex:1;min-width:110px">${[30, 60, 90, 120, 180].map(n => `<option value="${n}" ${n === defaultDur(it) ? "selected" : ""}>${n < 60 ? n + " min" : n / 60 + (n % 60 ? "" : "") + " h"}</option>`).join("")}</select></div>
          <div class="row" style="margin-top:8px"><button class="btn" data-act="sched">${IC.cal} Save date</button><button class="btn ghost" data-act="gcal">Add to Google Calendar ${IC.ext}</button></div>
        </div>

        <div class="d-sec"><h3>Lists</h3>
          <div class="lchk">${collections().map(c => { const on = (it.collections || []).includes(c); return `<button data-${on ? "untag" : "tag"}="${esc(c)}" aria-pressed="${on}"><span class="box">${on ? IC.check : ""}</span>${esc(c)}</button>`; }).join("")}</div>
          <div class="tagin" style="margin-top:8px"><input id="tagq" placeholder="${collections().length ? "New list…" : "Make a list, like Anime for a weekend"}" enterkeyhint="done"><button class="btn" data-act="addtag" style="min-height:36px">Add</button></div>
        </div>

        <div class="d-sec"><h3>Helps me learn about</h3>
          <div class="lchk tchk">${topics.filter(t => (it.topics || []).includes(t.id) || t.status === "exploring").map(t => { const on = (it.topics || []).includes(t.id); return `<button data-${on ? "untopic" : "linktopic"}="${esc(t.id)}" aria-pressed="${on}"><span class="box">${on ? IC.check : ""}</span>${esc(t.q)}</button>`; }).join("")}</div>
          <div class="tagin" style="margin-top:8px"><input id="topq" placeholder="${topics.length ? "Find or add a topic…" : "Something you're curious about"}" enterkeyhint="done" autocomplete="off"><button class="btn" data-act="addtopic" style="min-height:36px">Add</button></div>
          <div id="topsugg" class="chips"></div>
        </div>

        <div class="d-sec"><div class="th"><h3>Diary</h3><button class="lnk" data-act="log">${IC.plus} Log a date</button></div>
          ${logs.length ? `<div id="logs">${logs.map(l => `<div class="log"><div class="dt"><b>${new Date(l.date).getDate()}</b>${new Date(l.date).toLocaleDateString(undefined, new Date(l.date).getFullYear() === new Date().getFullYear() ? { month: "short" } : { month: "short", year: "numeric" })}</div>
            <div style="flex:1">${l.rating ? `<div class="stars">${"★".repeat(l.rating)}<span style="color:#3a3a42">${"★".repeat(5 - l.rating)}</span></div>` : ""}
              ${l.review ? `<div>${esc(l.review)}</div>` : ""}<div class="small mute">${esc([l.mood, l.with && "with " + l.with].filter(Boolean).join(" · "))}</div>
              <div class="row" style="margin-top:2px"><button class="x" data-editlog="${esc(l.id)}">Edit</button><button class="x" data-dellog="${esc(l.id)}">Delete</button></div></div>
            ${l.photo ? `<img data-photo="${esc(l.photo)}" alt="">` : ""}</div>`).join("")}</div>` : `<p class="mute small">When you finish it, tap ${SEEN[it.type]} above and it\'s logged for today. Use Log a date for another day or a re-${VERB[it.type].toLowerCase()}. Rating, review, mood, who with and a photo are all optional.</p>`}
        </div>

        <div class="d-sec"><h3>Notes</h3><textarea id="note" rows="2" placeholder="Who recommended it, why you saved it">${esc(it.note || "")}</textarea></div>
        ${onShelf ? `<div class="row" style="margin-top:26px;justify-content:center"><button class="btn ghost" data-act="remove" style="color:#ff8b75">Remove from shelf</button></div>` : ""}
      </div>`;
  }
  function defaultWhen(it) { const d = it.scheduled ? new Date(it.scheduled) : (() => { const x = new Date(); x.setDate(x.getDate() + (x.getHours() >= 19 ? 1 : 0)); x.setHours(20, 0, 0, 0); return x; })(); return `${ymd(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`; }
  function defaultDur(it) { const r = it.meta?.runtime; if (it.type === "movie" && r) return r > 150 ? 180 : r > 105 ? 120 : 90; return it.type === "youtube" || it.type === "article" ? 30 : 60; }
  function hydrate() {
    const it = current; if (!it) return;
    const [bd, blur] = backdropOf(it); if (bd) bgImg($("dbd"), bd, blur);
    sin.querySelectorAll("[data-photo]").forEach(async im => { im.src = await photoUrl(im.dataset.photo); });
  }
  async function showDetail(it) {
    openSheet(detail(it), "detail"); hydrate();
    if (!it.enriched && it.src) { const id = it.id; if (await enrich(it)) { if (find(it) && !String(it.id).startsWith("tmp-")) save(); if (current && current.id === id && sheetMode === "detail") { const st = sin.scrollTop; sin.innerHTML = detail(it); sin.scrollTop = st; hydrate(); } } else { const o = $("ovload"); if (o) o.textContent = ""; } }
  }
  function refresh() { if (!current) return; const st = sin.scrollTop; sin.innerHTML = detail(current); sin.scrollTop = st; hydrate(); }
  // Put a found item on the shelf (if not already) and return the stored copy.
  function ensure(it) {
    let s = find(it);
    if (s && !String(s.id).startsWith("tmp-")) return s;
    s = { ...it, id: uid(), added: Date.now(), status: "none", collections: [], logs: [] };
    if (tab === "search") addedInSearch = true;
    items.push(s); return s;
  }
  function commitNote() { if (!current) return; const n = $("note"); if (n && n.value !== (current.note || "")) { const s = ensure(current); s.note = n.value; current = s; save(); } }

  // log editor
  let draft = null;
  function logForm(it, log) {
    draft = { ...(log || { id: uid(), date: Date.now(), rating: 0 }), _new: !log, _photoBlob: null, _photoRemoved: false };
    return `${closeBtn}<div class="d-body" style="padding-top:56px">
      <h2 style="margin-bottom:4px">${esc(SEEN[it.type])}</h2><p class="mute" style="margin:0 0 6px">${esc(it.title)}</p>
      <label class="lbl" for="ldate">Date</label><input id="ldate" type="date" value="${ymd(new Date(draft.date))}" max="${ymd(new Date())}">
      <label class="lbl">Rating</label><div class="rate" id="rate">${[1, 2, 3, 4, 5].map(n => `<button data-rate="${n}" class="${draft.rating >= n ? "on" : ""}" aria-label="${n} star${n > 1 ? "s" : ""}">★</button>`).join("")}</div>
      <div class="flags" style="margin-top:14px"><button data-act="logfav" aria-pressed="${!!it.fav}">${IC.heart} Favourite</button></div>
      <label class="lbl" for="lrev">One-line review</label><input id="lrev" value="${esc(draft.review || "")}" placeholder="What stayed with you?">
      <label class="lbl">Mood</label><div class="moods" id="moods">${MOODS.map(md => `<button class="pill" aria-pressed="${draft.mood === md}" data-mood="${md}">${md}</button>`).join("")}</div>
      <label class="lbl" for="lwith">Who with</label><input id="lwith" value="${esc(draft.with || "")}" placeholder="Alone, or a friend's name">
      <label class="lbl">Photo</label><div class="photo-in"><img id="lprev" alt="" ${draft.photo ? "" : "hidden"}><label class="btn" for="lphoto">${draft.photo ? "Change photo" : "Add photo"}</label><input id="lphoto" type="file" accept="image/*" hidden>${draft.photo ? `<button class="btn ghost" data-act="nophoto">Remove</button>` : ""}</div>
      <div class="row" style="margin-top:28px"><button class="btn acc" data-act="savelog" style="flex:1">Save</button></div>
      <p class="mute small" style="text-align:center">Everything except the date is optional.</p></div>`;
  }
  async function showLog(it, log) {
    openSheet(logForm(it, log), "log");
    if (draft.photo) $("lprev").src = await photoUrl(draft.photo);
  }

  // quick "seen today"
  function seenToday(it) {
    const s = ensure(it);
    s.logs = s.logs || []; const log = { id: uid(), date: Date.now(), rating: 0 };
    s.logs.push(log); s.status = "done"; if (s.scheduled) s.scheduled = null; save();
    current = s; toast(`${SEEN[s.type]} today. Add a rating?`);
    showLog(s, log);
  }

  sin.addEventListener("click", async e => {
    if (Date.now() - tapAt < 450) return; // this click belongs to the tap that just opened the page
    const b = e.target.closest("button,[data-open]"); if (!b) return;
    const it = current; const a = b.dataset.act;
    if (a === "close") {
      if (sheetMode === "log" && it) { showDetail(it); return; }
      if (sheetMode === "detail" && returnTo) { const r = returnTo; returnTo = ""; r.startsWith(TT) ? showTopic(r.slice(3)) : showList(r); return; }
      if (sheetMode === "listform" && openList) { showList(openList); return; }
      if (sheetMode === "topicform" && openTopic) { showTopic(openTopic); return; }
      if (sheetMode === "topicform" && !openTopic && addFrom) { addFrom = false; showAdd(); return; }
      closeSheet(); return;
    }
    if (b.dataset.open && !it) { const x = items.find(i => i.id === b.dataset.open); if (x) { returnTo = back(); showDetail(x); } return; }
    if (b.dataset.golist) { showList(b.dataset.golist); return; }
    if (b.dataset.gotopic) { showTopic(b.dataset.gotopic); return; }
    if (b.dataset.tstatus) { const t = topicById(openTopic); if (!t) return; t.status = b.dataset.tstatus; touchTopic(t); sin.querySelectorAll("[data-tstatus]").forEach(x => x.setAttribute("aria-pressed", x.dataset.tstatus === t.status)); toast({ someday: "Moved to Someday", exploring: "Now exploring, it's on Home", learned: "Nice, moved to Learned" }[t.status]); return; }
    if (b.dataset.delentry) { const t = topicById(openTopic); if (!t) return; if (b.dataset.confirm !== "1") { b.dataset.confirm = "1"; b.textContent = "Tap again"; return; } t.entries = t.entries.filter(x => x.id !== b.dataset.delentry); saveTopics(); const st = sin.scrollTop; showTopic(t.id); sin.scrollTop = st; return; }
    if (a === "tadd") { addToTopic(); return; }
    if (b.dataset.flt) { ltype = b.dataset.flt; showLibFilter(); renderLibrary(); return; }
    if (b.dataset.flf) { lflag = lflag === b.dataset.flf ? "" : b.dataset.flf; showLibFilter(); renderLibrary(); return; }
    if (a === "fclear") { ltype = "all"; lflag = ""; showLibFilter(); renderLibrary(); return; }
    if (a === "fdone") { closeSheet(); return; }
    if (a === "edittopic") { topicForm(openTopic); return; }
    if (a === "findtopic") { const tid = openTopic; closeSheet(); go("search"); target = TT + tid; drawTarget(); if (!$("q").value.trim()) $("sres").innerHTML = searchHint(); return; }
    if (a === "add-find") { closeSheet(); go("search"); setTimeout(() => $("q").focus(), 50); return; }
    if (a === "add-list") { openList = ""; listForm(""); return; }
    if (a === "add-topic") { openTopic = ""; addFrom = true; topicForm(""); return; }
    if (a === "quickq") { quickTopic(); return; }
    if (a === "pickall") { pickAll = true; showTargetPicker(); return; }
    if (b.dataset.picktopic) { const s = ensure(it); linkTopic(s, b.dataset.picktopic); if (s.status === "none") s.status = "want"; current = s; save(); touchTopic(topicById(b.dataset.picktopic)); refresh(); return; }
    if (a === "savetopic") {
      const q = $("tq").value.trim().replace(/\s+/g, " "), id = b.dataset.tid; if (!q) return toast("Write what you're curious about");
      let t; if (id) { t = topicById(id); t.q = q; touchTopic(t); } else t = newTopic(q);
      addFrom = false; toast(id ? "Topic saved" : "Saved to Someday"); showTopic(t.id); return;
    }
    if (a === "deltopic") {
      if (b.dataset.confirm !== "1") { b.dataset.confirm = "1"; b.textContent = "Tap again to delete"; return; }
      const id = b.dataset.tid; topics = topics.filter(t => t.id !== id); items.forEach(i => { if (i.topics) i.topics = i.topics.filter(x => x !== id); });
      if (target === TT + id) target = "";
      saveTopics(); save(); openTopic = ""; toast("Topic deleted"); closeSheet(); return;
    }
    if (a === "editlist") { listForm(openList); return; }
    if (a === "findfor") { const l = openList; closeSheet(); go("search"); target = l; drawTarget(); if (!$("q").value.trim()) $("sres").innerHTML = searchHint(); return; }
    if (b.dataset.target !== undefined) { target = b.dataset.target; closeSheet(); return; }
    if (a === "newtarget") { const v = ($("newtarget").value || "").trim().replace(/^#/, ""); if (!v) return; if (!lists.some(l => l.name === v)) { lists.push({ name: v, desc: "", created: Date.now() }); saveLists(); } target = v; toast(`Created ${v}`); closeSheet(); return; }
    if (a === "savelist") {
      const name = $("lname").value.trim().replace(/^#/, ""), desc = $("ldesc").value.trim(), old = b.dataset.old;
      if (!name) return toast("Give the list a name");
      if (name !== old && lists.some(l => l.name === name)) return toast("You already have a list with that name");
      if (old) { const l = lists.find(x => x.name === old); l.name = name; l.desc = desc; if (name !== old) items.forEach(i => { if ((i.collections || []).includes(old)) { i.collections = i.collections.map(c => c === old ? name : c); if (i.listAdded?.[old]) { i.listAdded[name] = i.listAdded[old]; delete i.listAdded[old]; } } }); }
      else lists.push({ name, desc, created: Date.now() });
      saveLists(); save(); toast(old ? "List saved" : "List created"); showList(name); return;
    }
    if (a === "dellist") {
      if (b.dataset.confirm !== "1") { b.dataset.confirm = "1"; b.textContent = "Tap again to delete"; return; }
      const old = b.dataset.old; lists = lists.filter(l => l.name !== old); items.forEach(i => { if (i.collections) i.collections = i.collections.filter(c => c !== old); });
      saveLists(); save(); openList = ""; toast("List deleted"); closeSheet(); return;
    }
    if (a === "settings-save") return;
    if (!it) return;
    if (b.dataset.flag) {
      const f = b.dataset.flag, s = ensure(it); current = s; s[f] = !s[f];
      if (f === "excited" && s.excited && s.status === "none") s.status = "want";
      save(); toast(s[f] ? (f === "fav" ? "Added to Favourites" : "Marked as excited") : (f === "fav" ? "Removed from Favourites" : "No longer marked excited")); refresh(); return;
    }
    if (b.dataset.status) {
      const k = b.dataset.status; const s = ensure(it); current = s;
      if (k === "done") { if (s.status === "done") { s.status = "want"; save(); refresh(); } else seenToday(s); return; }
      if (s.status === k) s.status = "none"; else { s.status = k; if (k === "doing") s.started = Date.now(); }
      save(); toast(s.status === "doing" ? `Marked as ${DOING[s.type].toLowerCase()}` : s.status === "want" ? "Added to Want to" : "Status cleared"); refresh(); return;
    }
    if (b.dataset.open) { const x = items.find(i => i.id === b.dataset.open); if (x) { returnTo = back(); showDetail(x); } return; }
    if (a === "want") { const s = ensure(it); s.status = s.status === "want" ? "none" : "want"; current = s; save(); toast(s.status === "want" ? "Added to your shelf" : "Removed from Want to"); refresh(); }
    else if (a === "seen") seenToday(it);
    else if (a === "log") { current = ensure(it); save(); showLog(current); }
    else if (a === "sched" || a === "gcal") {
      const t = new Date($("when").value); if (isNaN(t)) return toast("Pick a date and time");
      const s = ensure(it); if (s.status === "none") s.status = "want"; s.scheduled = t.getTime(); current = s; save();
      if (a === "gcal") {
        const end = new Date(t.getTime() + (+$("dur").value) * 60000), st = d => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
        window.open("https://calendar.google.com/calendar/render?action=TEMPLATE&text=" + encodeURIComponent(VERB[s.type] + ": " + s.title) + "&dates=" + st(t) + "/" + st(end) + "&details=" + encodeURIComponent((s.link || "") + (s.note ? "\n" + s.note : "")), "_blank");
      } else toast("Scheduled for " + fmtWhen(s.scheduled));
      refresh();
    }
    else if (a === "unsched") { it.scheduled = null; save(); refresh(); }
    else if (b.dataset.tag || b.dataset.untag) {
      const s = ensure(it); s.collections = s.collections || [];
      if (b.dataset.tag) addToList(s, b.dataset.tag);
      else s.collections = s.collections.filter(c => c !== b.dataset.untag);
      current = s; save(); refresh();
    }
    else if (a === "addtag") addTagFromInput();
    else if (b.dataset.linktopic || b.dataset.untopic) {
      const s = ensure(it); s.topics = s.topics || [];
      if (b.dataset.linktopic) { linkTopic(s, b.dataset.linktopic); if (s.status === "none") s.status = "want"; }
      else s.topics = s.topics.filter(x => x !== b.dataset.untopic);
      current = s; save(); refresh();
    }
    else if (a === "addtopic") addTopicFromInput();
    else if (b.dataset.editlog) showLog(it, it.logs.find(l => l.id === b.dataset.editlog));
    else if (b.dataset.dellog) {
      const l = it.logs.find(x => x.id === b.dataset.dellog); if (l?.photo) delPhoto(l.photo);
      it.logs = it.logs.filter(x => x.id !== b.dataset.dellog); if (!it.logs.length && it.status === "done") it.status = "want"; save(); refresh();
    }
    else if (a === "remove") {
      if (b.dataset.confirm !== "1") { b.dataset.confirm = "1"; b.textContent = "Tap again to remove"; return; }
      (it.logs || []).forEach(l => l.photo && delPhoto(l.photo));
      items = items.filter(x => x.id !== it.id); save(); toast("Removed"); closeSheet();
    }
    // log form
    else if (a === "logfav") { const s = ensure(it); s.fav = !s.fav; current = s; save(); b.setAttribute("aria-pressed", s.fav); }
    else if (b.dataset.rate) { draft.rating = draft.rating === +b.dataset.rate ? 0 : +b.dataset.rate; $("rate").querySelectorAll("button").forEach(x => x.classList.toggle("on", +x.dataset.rate <= draft.rating)); }
    else if (b.dataset.mood) { draft.mood = draft.mood === b.dataset.mood ? "" : b.dataset.mood; $("moods").querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", x.dataset.mood === draft.mood)); }
    else if (a === "nophoto") { draft._photoRemoved = true; draft._photoBlob = null; $("lprev").hidden = true; b.remove(); }
    else if (a === "savelog") {
      const s = ensure(it); s.logs = s.logs || [];
      const dv = $("ldate").value; const d = dv ? parseYmd(dv) : new Date();
      const keepTime = new Date(draft.date); if (dv === ymd(keepTime)) d.setHours(keepTime.getHours(), keepTime.getMinutes());
      const log = { id: draft.id, date: d.getTime(), rating: draft.rating || 0, review: $("lrev").value.trim(), mood: draft.mood || "", with: $("lwith").value.trim(), photo: draft.photo || "" };
      try {
        if (draft._photoBlob) { if (log.photo) delPhoto(log.photo); log.photo = "p-" + uid(); await putPhoto(log.photo, draft._photoBlob); }
        else if (draft._photoRemoved && log.photo) { delPhoto(log.photo); log.photo = ""; }
      } catch { toast("Photo couldn't be saved"); log.photo = ""; }
      const i = s.logs.findIndex(l => l.id === log.id); i >= 0 ? s.logs[i] = log : s.logs.push(log);
      s.status = "done"; if (s.scheduled && s.scheduled < Date.now() + 3600e3) s.scheduled = null;
      current = s; save(); toast("Saved to your diary"); showDetail(s);
    }
  });
  sin.addEventListener("change", async e => {
    if (e.target.id === "lphoto" && e.target.files[0]) {
      try { draft._photoBlob = await shrink(e.target.files[0]); draft._photoRemoved = false; const p = $("lprev"); p.src = URL.createObjectURL(draft._photoBlob); p.hidden = false; }
      catch { toast("That photo couldn't be read"); }
    }
  });
  sin.addEventListener("focusout", e => {
    if (e.target.id === "note") commitNote();
    if (e.target.id === "prog" && current) { current.progress = e.target.value.trim(); save(); }
  });
  function addTagFromInput() {
    const v = ($("tagq")?.value || "").trim(); if (!v || !current) return;
    const s = ensure(current); addToList(s, v); current = s; save(); toast(`Added to ${v}`); refresh();
  }
  sin.addEventListener("input", e => {
    if (e.target.id !== "topq" || !current) return;
    const q = e.target.value.trim().toLowerCase(), box = $("topsugg"); if (!box) return;
    const have = new Set(current.topics || []);
    const v = q ? topics.filter(t => !have.has(t.id) && t.status !== "exploring" && (t.q.toLowerCase().includes(q) || fuzzy(q, { title: t.q, by: "" }) > 0)).slice(0, 6) : [];
    box.innerHTML = v.map(t => `<button class="chip intopic" data-picktopic="${esc(t.id)}">${IC.bulb}${esc(t.q)}</button>`).join("");
  });
  function addTopicFromInput() {
    const v = ($("topq")?.value || "").trim(); if (!v || !current) return;
    const t = newTopic(v); const s = ensure(current); linkTopic(s, t.id); if (s.status === "none") s.status = "want"; current = s; save(); toast("Linked to your topic"); refresh();
  }
  sin.addEventListener("keydown", e => {
    if (e.target.id === "topq" && e.key === "Enter") { e.preventDefault(); addTopicFromInput(); }
    if (e.target.id === "tadd" && e.key === "Enter") { e.preventDefault(); addToTopic(); }
    if (e.target.id === "quickq" && e.key === "Enter") { e.preventDefault(); quickTopic(); }
    if (e.target.id === "tagq" && e.key === "Enter") { e.preventDefault(); addTagFromInput(); }
    if (e.target.id === "newtarget" && e.key === "Enter") { e.preventDefault(); sin.querySelector('[data-act="newtarget"]')?.click(); }
    if (e.target.id === "prog" && e.key === "Enter") { e.preventDefault(); e.target.blur(); }
  });

  // ---------- settings ----------
  function showSettings() {
    current = null;
    openSheet(`${closeBtn}<div class="d-body" style="padding-top:56px">
      <h2>Settings</h2>
      <label class="lbl" for="rly">Relay address</label>
      <input id="rly" type="text" inputmode="url" autocapitalize="off" autocomplete="off" spellcheck="false" value="${esc(localStorage.getItem(RELAY) || "")}" placeholder="https://shelf-relay….workers.dev">
      <p class="mute small">Film and series search goes through your Cloudflare relay, which gets around Jio's block.</p>
      <label class="lbl" for="tok">TMDB token (only if you have no relay)</label>
      <textarea id="tok" rows="2" autocomplete="off" spellcheck="false">${esc(localStorage.getItem(TOK) || "")}</textarea>
      <div class="d-sec"><h3>Backup</h3><p class="mute small">Your shelf lives only on this phone. Export a backup now and then to Files or iCloud Drive. Diary photos aren't included.</p>
      <div class="row"><button class="btn" id="exp">Export backup</button><label class="btn" for="impf">Import backup</label><input type="file" id="impf" accept="application/json,.json" hidden></div><p class="mute small" id="smsg"></p></div>
      <div class="row" style="margin-top:20px"><button class="btn acc" id="sdone" style="flex:1">Done</button></div>
      <p class="mute small" style="text-align:center;margin-top:20px">${items.length} items on your shelf</p>
      <p class="mute small" style="text-align:center;margin-top:4px;opacity:.7">Screen check: ${innerWidth}×${innerHeight} of ${screen.width}×${screen.height} · view ${Math.round(visualViewport?.height || 0)} · ${standalone ? "home screen app" : "browser"} · bar ${Math.round($("tabs").getBoundingClientRect().bottom)} pad ${getComputedStyle($("tabs")).paddingBottom}</p></div>`, "settings");
  }
  function saveSettings() {
    if (sheetMode !== "settings") return;
    let r = $("rly").value.trim(); if (r && !/^https:\/\//.test(r)) r = "https://" + r.replace(/^http:\/\//, "");
    r ? localStorage.setItem(RELAY, r) : localStorage.removeItem(RELAY);
    const t = $("tok").value.trim(); t ? localStorage.setItem(TOK, t) : localStorage.removeItem(TOK);
  }
  sheet.addEventListener("click", async e => {
    if (sheetMode !== "settings") return;
    const b = e.target.closest("button"); if (!b) return;
    if (b.id === "sdone" || b.dataset.act === "close") { saveSettings(); closeSheet(); }
    else if (b.id === "exp") {
      const blob = new Blob([JSON.stringify({ app: "shelf", v: 3, items, lists, topics }, null, 1)], { type: "application/json" });
      const file = new File([blob], `shelf-backup-${ymd(new Date())}.json`, { type: "application/json" });
      try {
        if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: "Shelf backup" });
        else { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = file.name; a.click(); }
        $("smsg").textContent = "Backup ready.";
      } catch { $("smsg").textContent = "Backup cancelled."; }
    }
  }, true);
  sheet.addEventListener("change", async e => {
    if (e.target.id !== "impf" || !e.target.files[0]) return;
    try {
      const d = JSON.parse(await e.target.files[0].text()); const inc = migrate(Array.isArray(d) ? d : d.items);
      const ids = new Set(items.map(i => i.id)); let n = 0;
      inc.forEach(i => { if (i && i.id && i.title && !ids.has(i.id)) { items.push(i); n++; } });
      if (Array.isArray(d.lists)) d.lists.forEach(l => { if (l?.name && !lists.some(x => x.name === l.name)) lists.push(l); });
      if (Array.isArray(d.topics)) d.topics.forEach(t => { if (t?.id && t.q && !topicById(t.id)) topics.push(t); });
      syncLists(); saveTopics(); save(); $("smsg").textContent = `Imported ${n} item${n === 1 ? "" : "s"}.`;
    } catch { $("smsg").textContent = "That file isn't a Shelf backup."; }
    e.target.value = "";
  });

  // ---------- global clicks ----------
  let tapStart = null, tapAt = 0;
  document.addEventListener("pointerdown", e => {
    const el = e.target.closest("[data-open]");
    tapStart = el && e.pointerType !== "mouse" && !e.target.closest("[data-quick],.status,.flags") ? { el, x: e.clientX, y: e.clientY, t: Date.now() } : null;
  }, true);
  document.addEventListener("pointerup", e => {
    const st = tapStart; tapStart = null;
    if (!st || Math.hypot(e.clientX - st.x, e.clientY - st.y) > 10 || Date.now() - st.t > 600) return;
    if (st.el.tagName === "BUTTON" && !st.el.classList.contains("pst")) return; // real buttons keep their own click
    const id = st.el.dataset.open, it = items.find(i => i.id === id) || found.find(i => i.id === id);
    if (!it) return;
    tapAt = Date.now();
    if (sheet.contains(st.el)) returnTo = back();
    showDetail(it);
  }, true);
  document.addEventListener("pointercancel", () => { tapStart = null; }, true);
  document.addEventListener("click", e => {
    if (Date.now() - tapAt < 450) return; // already opened on tap
    const qb = e.target.closest("[data-quick]");
    if (qb && !sheet.contains(qb)) { const id = qb.dataset.quick; const it = items.find(i => i.id === id) || found.find(i => i.id === id); if (it) quickAdd(it); return; }
    const o = e.target.closest("[data-open]");
    if (o && !sheet.contains(o)) {
      const id = o.dataset.open;
      const it = items.find(i => i.id === id) || found.find(i => i.id === id);
      if (it) showDetail(it); return;
    }
    const s = e.target.closest("[data-seen]"); if (s) { const it = items.find(i => i.id === s.dataset.seen); if (it) { current = it; seenToday(it); } return; }
    const m = e.target.closest("[data-more]"); if (m) { if (m.dataset.more === "topics") { ltab = "topics"; lq = ""; go("library"); return; } ltab = "titles"; if (m.dataset.more === "doing") { lstatus = "doing"; ltype = "all"; lflag = ""; } else if (m.dataset.more === "excited") { lstatus = "want"; ltype = "all"; lflag = "excited"; } else { lstatus = "want"; ltype = m.dataset.more; } go("library"); return; }
    const lc = e.target.closest("[data-list]"); if (lc && !sheet.contains(lc)) { showList(lc.dataset.list); return; }
    const tc = e.target.closest("[data-topic]"); if (tc && !sheet.contains(tc)) { showTopic(tc.dataset.topic); return; }
    const a = e.target.closest("[data-act]"); if (!a || sheet.contains(a)) return;
    if (a.dataset.act === "newlist") { openList = ""; listForm(""); return; }
    if (a.dataset.act === "add") { showAdd(); return; }
    if (a.dataset.act === "add-topic") { openTopic = ""; topicForm(""); return; }
    if (a.dataset.act === "target") { showTargetPicker(); return; }
    if (a.dataset.act === "settings") showSettings();
    if (a.dataset.act === "find") go("search");
  });

  document.addEventListener("keydown", e => { if (e.key === "Enter" && e.target.matches?.(".tile[data-open]")) e.target.click(); });
  let tt;
  function toast(t) { const el = $("toast"); el.textContent = t; el.classList.add("on"); clearTimeout(tt); tt = setTimeout(() => el.classList.remove("on"), 2200); }

  // Shortcut / share support: open the app with ?add=<link or title>
  const p = new URLSearchParams(location.search).get("add");
  drawTarget();
  if (p) { history.replaceState(null, "", location.pathname); go("search"); $("q").value = p; syncQx(); runSearch(p); }
  else render();

  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
})();
