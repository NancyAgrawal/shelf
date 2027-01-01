// Circle: remember what matters about your people.
// Everything lives in localStorage ("circle.v1") on this device. Nothing is sent anywhere.
(() => {
  const KEY = "circle.v1", $ = i => document.getElementById(i);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const EV = { 14: ["Inner circle", "Every 2 weeks"], 30: ["Friends", "Every month"], 90: ["Wider circle", "Every 3 months"] };
  const TIER = [14, 30, 90], RAD = [19, 32.5, 45], FRESH = 42; // "On my mind" fades after 6 weeks
  const COL = ["#b5533c", "#3f6c8f", "#a8741c", "#4f7a52", "#7a5aa0", "#a8556a", "#2f7d78"];
  const I = Object.fromEntries(Object.entries({
    ask: '<path d="M4 5h16v11H10l-5 4v-4H4z"/>', like: '<path d="M12 20S4 15 4 9a4 4 0 0 1 8-1.500A4 4 0 0 1 20 9c0 6-8 11-8 11z"/>',
    gift: '<path d="M4 11h16v9H4zM3 7h18v4H3zM12 7v13M12 7S10 3 7.500 3.500 8 7 12 7zm0 0s2-4 4.500-3.500S16 7 12 7z"/>',
    date: '<path d="M4 6h16v14H4zM4 10.500h16M8 3.500v4M16 3.500v4"/>', met: '<path d="m5 12.500 4.500 4.500L19 7"/>', x: '<path d="m6 6 12 12M18 6 6 18"/>',
    later: '<circle cx="12" cy="12" r="8.500"/><path d="M12 7v5l3.500 2"/>', plus: '<path d="M12 5v14M5 12h14"/>',
    gear: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>'
  }).map(([k, v]) => [k, `<svg class="ic" viewBox="0 0 24 24">${v}</svg>`]));

  // ---------- dates (always local calendar days) ----------
  const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const at = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d, 12); };
  const today = () => { const d = new Date(); d.setHours(12, 0, 0, 0); return d; };
  const day = n => { const d = today(); d.setDate(d.getDate() + n); return d; };
  const until = d => Math.round((d - today()) / 864e5);
  const fmt = d => d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
  const ago = n => n <= 0 ? "today" : n === 1 ? "yesterday" : n < 14 ? `${n} days ago` : n < 60 ? `${Math.round(n / 7)} weeks ago` : `${Math.round(n / 30)} months ago`;
  // A yearly date resolves to its next occurrence.
  const when = n => { const d = at(n.d); if (!n.y) return d; const t = today(); let x = new Date(t.getFullYear(), d.getMonth(), d.getDate(), 12); if (until(x) < 0) x = new Date(t.getFullYear() + 1, d.getMonth(), d.getDate(), 12); return x; };

  // ---------- data ----------
  const isDay = s => /^\d{4}-\d{2}-\d{2}$/.test(s || "");
  const okPhoto = s => typeof s === "string" && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(s) ? s : "";
  const okId = s => /^[a-z0-9]{4,40}$/.test(s || "") ? s : uid();
  // Everything read from storage or a backup passes through here.
  function norm(x) {
    const people = (Array.isArray(x?.people) ? x.people : []).filter(p => p && String(p.name || "").trim()).map((p, i) => ({
      id: okId(p.id), name: String(p.name).trim().slice(0, 60), tel: String(p.tel || "").replace(/\D/g, ""), c: COL.includes(p.c) ? p.c : COL[i % COL.length], photo: okPhoto(p.photo),
      every: EV[p.every] ? +p.every : 30, added: isDay(p.added) ? p.added : ymd(today()), last: isDay(p.last) ? p.last : "", hush: isDay(p.hush) ? p.hush : "",
      notes: (Array.isArray(p.notes) ? p.notes : []).filter(n => n && ["ask", "gift", "like", "date", "met"].includes(n.k) && n.t && (n.k !== "date" || isDay(n.d))).map(n => ({ k: n.k, t: String(n.t).slice(0, 200), ...(isDay(n.d) ? { d: n.d } : {}), ...(n.y ? { y: 1 } : {}), ...(n.done ? { done: 1 } : {}) }))
    }));
    const mind = (Array.isArray(x?.mind) ? x.mind : []).filter(m => m && m.t).map(m => ({ id: okId(m.id), t: String(m.t).slice(0, 200), added: isDay(m.added) ? m.added : ymd(today()), told: (Array.isArray(m.told) ? m.told : []).map(String) }));
    return { people, mind };
  }
  const read = () => { try { return norm(JSON.parse(localStorage.getItem(KEY))); } catch { return norm({}); } };
  let S = read();
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); return true; } catch { toast("Your phone's storage for this app is full. Remove a photo and try again."); return false; } }
  try { navigator.storage?.persist?.(); } catch {}
  const find = id => S.people.find(p => p.id === id);
  const since = p => Math.max(0, -until(at(p.last || p.added)));
  const over = p => since(p) > p.every;
  const spokeText = p => p.last ? `Spoke ${ago(since(p))}` : "Just added";
  const first = (p, k) => p.notes.find(n => n.k === k && !n.done);
  const dates = p => p.notes.filter(n => n.k === "date").map(n => ({ n, d: when(n) })).filter(x => until(x.d) >= 0).sort((a, b) => a.d - b.d);
  const onMind = () => S.mind.filter(m => -until(at(m.added)) <= FRESH);

  // Change something, save, and offer undo.
  let undo = null, tt;
  function change(fn, msg, after) {
    const old = JSON.stringify(S), y = scrollY; fn();
    if (!save()) { S = norm(JSON.parse(old)); draw(); return false; }
    draw(); scrollTo(0, y);
    if (msg) toast(msg, () => { S = norm(JSON.parse(old)); save(); draw(); scrollTo(0, y); if (after && !$("sheet").hidden) after(); });
    return true;
  }
  function toast(t, u) { undo = u || null; const e = $("toast"); e.innerHTML = `<span>${esc(t)}</span>${u ? "<button data-undo>Undo</button>" : '<span style="width:6px"></span>'}`; e.hidden = false; clearTimeout(tt); tt = setTimeout(() => e.hidden = true, 5000); }

  // ---------- suggestions ----------
  const low = t => /^[A-Z][a-z]/.test(t) ? t[0].toLowerCase() + t.slice(1) : t;
  function idea(p) {
    const ds = dates(p), t = ds.find(x => until(x.d) === 0), nm = p.name.split(" ")[0];
    const past = p.notes.find(n => n.k === "date" && !n.y && until(at(n.d)) < 0 && until(at(n.d)) >= -5), a = first(p, "ask");
    if (t) return t.n.y ? { s: -200, t: `Wish ${nm} a happy ${low(t.n.t)}`, w: "Today", m: `Happy ${low(t.n.t)} ${nm}! Hope today is full of your favourite things.` }
      : { s: -200, t: `Think of ${nm} today`, w: `${t.n.t} today`, m: `Hey ${nm}! Thinking of you today. All the best for the ${low(t.n.t)}!` };
    if (past) return { s: -150, t: `Ask ${nm} how it went`, w: `${past.t}, ${ago(-until(at(past.d)))}`, m: `Hey ${nm}! How did the ${low(past.t)} go?` };
    return { s: over(p) ? -since(p) / p.every : 9, t: `Say hi to ${nm}`, w: p.last ? `You last spoke ${ago(since(p))}` : `You added ${nm} ${ago(since(p))}`, m: `Hey ${nm}! How have you been?`, h: a ? `Ask about: ${a.t}` : "" };
  }
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
  const waLink = (p, m) => { const q = encodeURIComponent(m); return ios ? `whatsapp://send?${p.tel ? `phone=${p.tel}&` : ""}text=${q}` : `https://wa.me/${p.tel}?text=${q}`; };
  const msgBtn = (p, m) => `<a class="btn" data-wa="${p.id}" ${ios ? "" : 'target="_blank" rel="noopener"'} href="${esc(waLink(p, m))}">Message</a>`;
  const av = p => p.photo ? `<span class="av"><img alt="" src="${p.photo}"></span>` : `<span class="av l" style="--c:${p.c}">${esc([...p.name][0].toUpperCase())}</span>`;

  // ---------- home ----------
  let tab = "home", seg = "all", q = "", cur = null, view = "";
  function orb() {
    const out = [];
    TIER.forEach((e, t) => {
      const all = S.people.filter(p => p.every === e).sort((a, b) => since(b) / b.every - since(a) / a.every), cap = [6, 10, 15][t];
      const ids = S.people.map(p => p.id), sh = all.slice(0, all.length > cap ? cap - 1 : cap).sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)), more = all.length - sh.length, n = sh.length + (more ? 1 : 0), w = [54, n > 7 ? 40 : 46, n > 7 ? 34 : 42][t];
      const pos = i => { const a = (i * 360 / n + [-90, -60, -104][t]) * Math.PI / 180; return `--w:${w}px;left:${50 + RAD[t] * Math.cos(a)}%;top:${50 + RAD[t] * Math.sin(a)}%`; };
      sh.forEach((p, i) => { const left = Math.max(0, 100 - since(p) / p.every * 100);
        out.push(`<button class="dot ${over(p) ? "far" : ""}" data-p="${p.id}" aria-label="${esc(p.name)}, ${spokeText(p)}" style="${pos(i)}">${av(p)}${left ? `<svg class="arc" viewBox="0 0 50 50"><circle cx="25" cy="25" r="24" pathLength="100" stroke-dasharray="${left} 100"/></svg>` : ""}${t === 0 || n <= 7 ? `<em>${esc(p.name.split(" ")[0].slice(0, 10))}</em>` : ""}</button>`); });
      if (more) out.push(`<button class="dot more" data-tab="people" aria-label="${more} more people" style="${pos(n - 1)}">+${more}</button>`);
    });
    const m = onMind().length;
    return `<div class="orb" id="orb">${[...RAD].reverse().map(r => `<i style="--i:${50 - r}%"></i>`).join("")}<b role="button" tabindex="0" data-you>You<small>${m ? `${m} on mind` : "on my mind"}</small></b>${out.join("")}</div>`;
  }
  function home() {
    if (!S.people.length) return `<div class="calm"><h2>Bring in your people</h2><p class="m" style="font-size:16px;margin-bottom:22px">Start with the 5 to 10 you never want to lose touch with. You can add more any time.</p><div class="row" style="flex-wrap:wrap"><button class="btn" data-imp>From my contacts</button><button class="btn g" data-new>Add by name</button></div><p class="m" style="margin-top:26px">Everything stays on this phone.</p><button class="pill" data-set style="margin-top:14px">Restore a backup</button></div>`;
    const N = S.people.filter(p => !(p.hush && until(at(p.hush)) >= 0)).map(p => ({ p, i: idea(p) })).filter(x => x.i.s < 0).sort((a, b) => a.i.s - b.i.s).slice(0, 3);
    const all = S.people.flatMap(p => dates(p).map(x => ({ p, ...x }))).sort((a, b) => a.d - b.d), up = all.filter(x => !x.n.y).slice(0, 8), bd = all.filter(x => x.n.y).slice(0, 3);
    return (N.length ? `<div class="heroes" id="hs">${N.map(({ p, i }) => `<article class="hero" style="--c:${p.c}">${p.photo ? `<img alt="" src="${p.photo}">` : `<span class="big" aria-hidden="true">${esc([...p.name][0].toUpperCase())}</span>`}<div><button data-p="${p.id}"><h2>${esc(i.t)}</h2></button><p class="why">${esc(i.w)}</p>${i.h ? `<p class="hint">${esc(i.h)}</p>` : ""}<p class="say">${esc(i.m)}</p><div class="row">${msgBtn(p, i.m)}<button class="rb" data-spoke="${p.id}" aria-label="We already spoke">${I.met}</button><button class="rb" data-later="${p.id}" aria-label="Remind me in 3 days">${I.later}</button></div></div></article>`).join("")}</div><div class="dots" id="dots">${N.length > 1 ? N.map((_, i) => `<i class="${i ? "" : "on"}"></i>`).join("") : ""}</div>` : '<div class="calm"><h2>All caught up</h2><p class="m">Nobody needs anything from you today.</p></div>') +
      `<div class="sh"><h3>Your circle</h3><p class="m">Hold and drag someone closer to talk more often. Tap You for what's on your mind.</p></div>${orb()}` +
      (up.length ? `<div class="sh"><h3>Coming up</h3></div><div class="rail">${up.map(({ p, n, d }) => `<button class="dc" data-p="${p.id}">${av(p)}<b>${fmt(d)}</b>${esc(p.name)}<br><span class="m">${esc(n.t)}</span></button>`).join("")}</div>` : "") +
      (bd.length ? `<p class="m" style="padding:30px 18px 0">Every year: ${bd.map(({ p, n, d }) => `${esc(p.name)}'s ${esc(low(n.t))} ${fmt(d)}`).join(", ")}</p>` : "");
  }

  // ---------- people ----------
  const KS = { gifts: "gift", ask: "ask" };
  const list = () => S.people.filter(p => (!KS[seg] || first(p, KS[seg])) && (!q || [p.name, ...p.notes.map(n => n.t)].join(" ").toLowerCase().includes(q.toLowerCase()))).sort((a, b) => a.name.localeCompare(b.name)).map(p => {
    const hit = q && p.notes.find(n => n.t.toLowerCase().includes(q.toLowerCase())), sub = KS[seg] ? p.notes.filter(n => n.k === KS[seg] && !n.done).map(n => n.t).join(", ") : hit ? hit.t : "";
    return `<button class="li" data-p="${p.id}">${av(p)}<span>${esc(p.name)}${sub ? `<br><span class="m">${esc(sub)}</span>` : ""}</span>${KS[seg] ? "" : `<em class="${over(p) ? "far" : ""}">${p.last ? ago(since(p)) : "new"}</em>`}</button>`;
  }).join("") || `<p class="m" style="padding:18px">${q ? "Nobody matches that." : KS[seg] ? "Nothing noted yet. Jot it below and it lands here." : "Nobody here yet."}</p>`;
  const people = () => `<div class="hd"><h1>People</h1><div class="row"><button class="rb" data-set aria-label="Settings">${I.gear}</button><button class="rb" data-more aria-label="Add people">${I.plus}</button></div></div><input class="sb" id="q" type="search" autocomplete="off" placeholder="Search names, gifts, likes" aria-label="Search people and notes" value="${esc(q)}"><div class="row" style="padding:8px 18px;overflow-x:auto">${[["all", "Everyone"], ["gifts", "Gift ideas"], ["ask", "Talk about"]].map(([k, l]) => `<button class="pill" data-seg="${k}" aria-pressed="${seg === k}">${l}</button>`).join("")}</div><div id="list">${list()}</div>`;

  function draw() {
    $("app").innerHTML = tab === "home" ? home() : people(); $("jot").hidden = !S.people.length;
    document.querySelectorAll("nav [data-tab]").forEach(b => b.dataset.tab === tab ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current"));
    const h = $("hs"); if (h) h.onscroll = () => { const k = Math.round(h.scrollLeft / h.clientWidth); [...$("dots").children].forEach((d, i) => d.className = i === k ? "on" : ""); };
  }

  // ---------- sheets ----------
  const X = `<button class="rb x" data-close aria-label="Close">${I.x}</button>`;
  function open(h, v, keep) { const s = $("sheet"), top = s.scrollTop; s.innerHTML = X + h; s.hidden = $("scrim").hidden = false; document.body.style.overflow = "hidden"; view = v; s.scrollTop = keep ? top : 0; }
  function close() { if ($("sheet").hidden) return; $("sheet").hidden = $("scrim").hidden = true; $("sheet").innerHTML = ""; document.body.style.overflow = ""; cur = null; view = ""; draw(); }
  const SEC = [["ask", "Talk about", "Something to ask or tell"], ["gift", "Gift ideas", "Add a gift idea"], ["like", "Good to know", "Likes, sizes, allergies, anything"]];
  const box = (label, attr) => `<button ${attr} aria-label="${esc(label)}"><span class="ck" style="padding:0"></span></button>`;
  const typeRow = (k, ph) => `<form class="t" data-f="${k}">${I.plus}<input id="in-${k}" maxlength="200" autocomplete="off" enterkeyhint="done" placeholder="${ph}" aria-label="${ph}"></form>`;
  const calUrl = (p, n) => { const d = when(n), e = new Date(d); e.setDate(e.getDate() + 1); const f = x => ymd(x).replace(/-/g, ""); return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(`${p.name}: ${n.t}`)}&dates=${f(d)}/${f(e)}${n.y ? "&recur=RRULE:FREQ%3DYEARLY" : ""}`; };
  function person(p) {
    const same = view === "person" && cur === p.id, i = idea(p); cur = p.id;
    const ds = p.notes.map((n, x) => ({ n, x })).filter(({ n }) => n.k === "date" && (n.y || until(at(n.d)) >= -5)).sort((a, b) => (a.n.y || 0) - (b.n.y || 0) || when(a.n) - when(b.n)), met = p.notes.filter(n => n.k === "met").slice(-3).reverse();
    const mine = onMind().filter(m => !m.told.includes(p.id)).slice(-4).reverse();
    open(`<div class="who">${av(p)}<div><h2>${esc(p.name)}</h2><p class="m">${spokeText(p)}</p></div></div><div class="body"><div class="row" style="flex-wrap:wrap">${msgBtn(p, i.m)}<button class="btn g" data-spoke="${p.id}">We spoke</button></div>` +
      SEC.map(([k, h, ph]) => { const it = p.notes.map((n, x) => ({ n, x })).filter(({ n }) => n.k === k && !n.done), dn = p.notes.filter(n => n.k === k && n.done);
        return `<section class="sec"><h3>${h}${it.length > 1 ? `<span>${it.length}</span>` : ""}</h3>${it.map(({ n, x }) => `<div class="t">${k === "like" ? `<button data-tick="${x}" aria-label="Remove: ${esc(n.t)}">${I.x.replace('class="ic"', 'class="ic" style="width:15px;color:#77736c"')}</button>` : box(`${k === "gift" ? "Given" : "Done"}: ${n.t}`, `data-tick="${x}"`)}<span class="ed" data-ed="${x}">${esc(n.t)}</span></div>`).join("")}${k === "ask" ? mine.map(m => `<div class="t">${box(`Told ${p.name}: ${m.t}`, `data-told="${m.id}"`)}<span>${esc(m.t)}<small>On your mind</small></span></div>`).join("") : ""}${typeRow(k, ph)}${dn.length ? `<p class="m" style="margin-top:10px">Already given: ${esc(dn.map(n => n.t).join(", "))}</p>` : ""}</section>`; }).join("") +
      `<section class="sec"><h3>How often to talk</h3><div class="tier" style="margin-top:10px">${Object.entries(EV).map(([k, [l, s]]) => `<button data-ev="${k}" aria-pressed="${+k === p.every}">${l}<small>${s}</small></button>`).join("")}</div></section>` +
      `<section class="sec"><h3>Dates</h3>${ds.map(({ n, x }) => `<div class="t"><span>${esc(n.t)}<small>${fmt(when(n))}${n.y ? ", every year" : ""}</small></span><a class="lk m" target="_blank" rel="noopener" href="${esc(calUrl(p, n))}">Add to calendar</a><button data-tick="${x}" aria-label="Remove date: ${esc(n.t)}">${I.x.replace('class="ic"', 'class="ic" style="width:15px;color:#77736c"')}</button></div>`).join("")}<form class="df" data-f="date"><input id="in-date" maxlength="80" autocomplete="off" placeholder="Interview, trip, race" aria-label="What is the date for"><input id="in-day" type="date" aria-label="Date"><button class="btn g">Add</button></form></section>` +
      (met.length ? `<section class="sec"><h3>Lately</h3>${met.map(n => `<div class="t"><span>${esc(n.t)}</span><span class="m" style="flex:none">${n.d ? fmt(at(n.d)) : ""}</span></div>`).join("")}</section>` : "") +
      `<div style="margin-top:30px"><button class="pill" data-edit="${p.id}">Edit name, number or photo</button></div></div>`, "person", same);
  }
  function you() {
    const same = view === "you"; cur = null; const now = onMind().slice().reverse(), old = S.mind.length - now.length;
    open(`<div class="who" style="display:block"><h2>On my mind</h2><p class="m" style="margin-top:6px">What you're into right now. It shows up under Talk about for each person until you've told them.</p></div><div class="body">${typeRow("mind", "A show, an idea, a funny story")}${now.map(m => `<div class="t"><span>${esc(m.t)}<small>${m.told.length ? `Told ${esc(m.told.map(i => find(i)?.name.split(" ")[0]).filter(Boolean).join(", "))}` : "Not told anyone yet"}</small></span><button data-unmind="${m.id}" aria-label="Remove: ${esc(m.t)}">${I.x.replace('class="ic"', 'class="ic" style="width:15px;color:#77736c"')}</button></div>`).join("")}<p class="m" style="margin-top:16px">Things fade after 6 weeks so this stays fresh.${old ? ` ${old} faded so far.` : ""}</p></div>`, "you", same);
  }

  // ---------- jot: sorts a plain sentence with simple rules, on the phone ----------
  const MO = "jan feb mar apr may jun jul aug sep oct nov dec".split(" "), WD = "sun mon tue wed thu fri sat".split(" ");
  const MON = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
  function dateIn(s) {
    let m; const t = today(), real = (y, mo, d) => { const x = new Date(y, mo, d, 12); return x.getMonth() === mo % 12 ? x : null; };
    const fwd = (mo, d) => { let x = real(t.getFullYear(), mo, d); if (!x || until(x) < 0) x = real(t.getFullYear() + 1, mo, d); return x; }, mi = w => MO.indexOf(w.slice(0, 3).toLowerCase());
    if ((m = s.match(new RegExp(`\\b(?:on )?(?:the )?(\\d{1,2})(?:st|nd|rd|th)?(?: of)? ${MON}\\b`, "i")))) { const x = fwd(mi(m[2]), +m[1]); if (x) return [x, m[0]]; }
    if ((m = s.match(new RegExp(`\\b(?:on )?${MON} (\\d{1,2})(?:st|nd|rd|th)?\\b`, "i")))) { const x = fwd(mi(m[1]), +m[2]); if (x) return [x, m[0]]; }
    if ((m = s.match(/\b(?:on )?(?:the )?(\d{1,2})(?:st|nd|rd|th)\b/i))) { let x = real(t.getFullYear(), t.getMonth(), +m[1]); if (!x || until(x) < 0) x = real(t.getFullYear(), t.getMonth() + 1, +m[1]); if (x) return [x, m[0]]; }
    if ((m = s.match(/\b(today|tonight|tomorrow|next week)\b/i))) return [day({ today: 0, tonight: 0, tomorrow: 1, "next week": 7 }[m[1].toLowerCase()]), m[0]];
    if ((m = s.match(/\bin (\d+|a|two|three) (day|week|month)s?\b/i))) { const n = { a: 1, two: 2, three: 3 }[m[1].toLowerCase()] || +m[1]; return [day(n * { day: 1, week: 7, month: 30 }[m[2].toLowerCase()]), m[0]]; }
    if ((m = s.match(/\b(?:on |this |next |coming )?(sun|mon|tues|wednes|thurs|fri|satur)day\b/i) || s.match(/\b(?:on|this|next) (sun|mon|tue|wed|thu|fri|sat)\b/i))) { const n = WD.indexOf(m[1].slice(0, 3).toLowerCase()); return [day((n - t.getDay() + 7) % 7 || 7), m[0]]; }
  }
  const rx = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), word = (w, f = "iu") => new RegExp(`(?<![\\p{L}\\p{N}])${rx(w)}(?:['’]s)?(?![\\p{L}\\p{N}])`, f);
  function whoIn(s) {
    const full = S.people.filter(p => word(p.name).test(s)).sort((a, b) => b.name.length - a.name.length); if (full.length) return [full[0]];
    return S.people.filter(p => { const f = p.name.split(" ")[0]; return f.length > 1 && word(f).test(s); });
  }
  const cap1 = t => t ? t[0].toUpperCase() + t.slice(1) : "";
  function parse(s, fix) {
    const c0 = fix ? [fix] : whoIn(s), p = c0.length === 1 ? c0[0] : null, out = []; if (!p) return { p, out, maybe: c0 };
    const strip = t => t.replace(word(p.name, "giu"), " ").replace(word(p.name.split(" ")[0], "giu"), " ").replace(/\s+/g, " ").trim();
    const tidy = t => { t = strip(t); let o; do { o = t; t = t.replace(/^(she|he|they|and|is|has|have|got|just|also|a|an|the|her|his|their|on|for|with|loves?|likes?|wants?|needs?|into|gift idea|gift|would love)(?![\p{L}])[:\s]*/iu, ""); } while (o !== t); return cap1(t.replace(/\s+(is|on|the)$/i, "").trim()); };
    for (const c of s.split(/[.,;\n]+(?!\d)|\band\b(?= (?:she |he |they )?(?:is|has|loves?|likes?|wants?|needs?)\b)|\bbut\b/i)) {
      if (!c?.trim()) continue;
      if (/\b(met|saw|called|spoke|talked|caught up)\b/i.test(c)) { out.push({ k: "met", t: cap1(strip(c).replace(/\b(with|to)\s*$/, "").trim()).slice(0, 200), d: ymd(today()) }); continue; }
      const w = dateIn(c);
      if (w) { const y = /birthday|bday|anniversary/i.exec(c); out.push({ k: "date", t: y ? (/ann/i.test(y[0]) ? "Anniversary" : "Birthday") : tidy(c.replace(w[1], " ")).slice(0, 200) || "Plan", d: ymd(w[0]), ...(y ? { y: 1 } : {}) }); continue; }
      const k = /\b(gift|wants?|needs?|would love)\b/i.test(c) ? "gift" : /\b(loves?|likes?|into|obsessed|favou?rite|allergic)\b/i.test(c) ? "like" : "ask", t = tidy(c).slice(0, 200); if (t) out.push({ k, t });
    }
    return { p, out };
  }
  let ctx = null;
  const LAB = { ask: "Talk about", like: "Good to know", gift: "Gift idea" };
  function sorted() {
    const s = $("tx").value, { p, out, maybe } = parse(s, ctx), b = $("sv"); b.hidden = !p || !out.length; $("try").hidden = !!s.trim();
    $("got").innerHTML = !s.trim() ? "" : !p ? `<p class="m">${maybe.length > 1 ? "Which one?" : "Who is this about?"}</p><div class="row" style="flex-wrap:wrap;margin-top:10px">${(maybe.length ? maybe : S.people).map(p => `<button class="pill" data-who="${p.id}">${esc(p.name)}</button>`).join("")}</div>`
      : `<div class="row">${av(p)}<span>${esc(p.name)}</span></div>` + out.map(n => `<div class="n">${I[n.k]}<span>${esc(n.t)}<small>${n.k === "date" ? n.y ? `${fmt(at(n.d))}, every year` : `${fmt(at(n.d))}. Home will remind you to ask how it went` : n.k === "met" ? "Marks you as in touch today" : LAB[n.k]}</small></span></div>`).join("");
  }
  function jot(p, title) {
    ctx = p || null; cur = null;
    open(`<div class="add"><h3 style="padding-right:50px">${esc(title || (p ? `What's new with ${p.name}?` : "What's new?"))}</h3><textarea id="tx" rows="3" maxlength="1000" aria-label="Note" placeholder="Say it how you'd tell a friend"></textarea><div class="got" id="got"></div><div class="row"><button class="btn" data-save id="sv" hidden>Save</button>${title ? '<button class="pill" data-close>Nothing to add</button>' : ""}</div><p class="m" id="try" style="margin-top:18px">Type, or use the mic on your keyboard. For example: “Met ${esc((p || S.people[0]).name.split(" ")[0])} for coffee. Interview on the 14th, wants a coffee grinder.”</p></div>`, "jot");
    if (!title) $("tx").focus();
  }

  // ---------- adding people ----------
  const more = () => open(`<div class="pad"><h3>Add people</h3><div class="row" style="margin-top:18px;flex-wrap:wrap"><button class="btn" data-imp>From my contacts</button><button class="btn g" data-new>Add by name</button></div></div>`, "more");
  let pend = [];
  const importer = () => open(`<div class="pad"><h3>From your contacts</h3><p class="m" style="margin:8px 0 18px">iPhone doesn't let web apps open your contacts, so you hand them over once as a file. It's read on this phone and isn't uploaded.</p><ol class="steps"><li>Open the <b>Contacts</b> app and tap <b>Lists</b> at the top left.</li><li>Hold <b>All Contacts</b> (or any list) and tap <b>Export</b>.</li><li>Tap <b>Export</b> again, then <b>Save to Files</b>.</li><li>Come back here and choose that file.</li></ol><div style="margin-top:22px"><label class="btn" for="vcf">Choose the file</label><input type="file" id="vcf" accept=".vcf,text/vcard,text/x-vcard,text/directory"></div><p class="m" id="imsg" role="status" style="margin-top:14px"></p></div>`, "imp");
  // Reads vCards: name, mobile number, birthday and photo.
  function vcards(txt) {
    const un = s => s.replace(/\\n/gi, " ").replace(/\\([,;\\])/g, "$1").trim();
    return txt.replace(/\r\n?/g, "\n").replace(/\n[ \t]/g, "").split(/BEGIN:VCARD/i).slice(1).map(c => {
      const o = { name: "", tels: [], bday: "", photo: "" };
      for (const l of c.split("\n")) {
        const i = l.indexOf(":"); if (i < 0) continue; const key = l.slice(0, i).replace(/^item\d+\./i, "").toUpperCase(), v = l.slice(i + 1), k = key.split(";")[0];
        if (k === "FN") o.name = un(v); else if (k === "N" && !o.name) { const [f, g] = v.split(/(?<!\\);/); o.name = un(`${g || ""} ${f || ""}`); } else if (k === "ORG" && !o.name) o.name = un(v.replace(/;/g, " "));
        else if (k === "TEL") o.tels.push({ v, m: /CELL|IPHONE|MOBILE/.test(key) });
        else if (k === "BDAY") { const m = v.match(/(\d{4}|--)-?(\d{2})-?(\d{2})/); if (m) o.bday = `${/^\d{4}$/.test(m[1]) && +m[1] > 1700 ? m[1] : "2000"}-${m[2]}-${m[3]}`; }
        else if (k === "PHOTO") { const d = v.match(/^data:image\/[a-z]+;base64,(.+)$/i); o.photo = d ? d[1] : /ENCODING=(B|BASE64)/.test(key) ? v : ""; }
      }
      o.tel = phone((o.tels.find(t => t.m) || o.tels[0])?.v || ""); return o;
    }).filter(o => o.name).sort((a, b) => a.name.localeCompare(b.name));
  }
  // WhatsApp links need the country code; a bare 10-digit number is taken as Indian.
  function phone(v) { const d = v.replace(/\D/g, ""); if (/^\s*\+/.test(v.replace(/^tel:/i, ""))) return d; if (d.startsWith("00")) return d.slice(2); if (d.length === 11 && d[0] === "0") return "91" + d.slice(1); return d.length === 10 ? "91" + d : d; }
  const shrink = src => new Promise(ok => { const im = new Image(); im.onload = () => { try { const n = 320, c = document.createElement("canvas"), m = Math.min(im.width, im.height); c.width = c.height = n; c.getContext("2d").drawImage(im, (im.width - m) / 2, (im.height - m) / 2, m, m, 0, 0, n, n); ok(okPhoto(c.toDataURL("image/jpeg", .78))); } catch { ok(""); } }; im.onerror = () => ok(""); im.src = src; });
  const picks = f => pend.map((c, i) => ({ c, i })).filter(({ c }) => !f || c.name.toLowerCase().includes(f.toLowerCase())).slice(0, 200).map(({ c, i }) => `<button class="li" data-c="${i}" aria-pressed="${!!c.on}"><span class="ck">${I.met}</span><span>${esc(c.name)}<br><span class="m">${[c.tel ? "Number" : "", c.bday ? "birthday" : "", c.photo ? "photo" : ""].filter(Boolean).join(", ") || "Name only"}</span></span></button>`).join("") || '<p class="m" style="padding:18px">No match.</p>';
  const picker = () => open(`<div style="padding:24px 0 0"><div style="padding:0 70px 14px 18px"><h3>Pick your people</h3><p class="m" style="margin-top:6px">${pend.length} found. Only the ones you tick are kept.</p></div><input class="sb" id="pq" type="search" autocomplete="off" placeholder="Search" aria-label="Search contacts"><div id="pl">${picks("")}</div><div class="sticky"><button class="btn" data-impok id="pok" hidden>Add</button></div></div>`, "pick");
  const pickN = () => { const n = pend.filter(c => c.on).length; $("pok").hidden = !n; $("pok").textContent = `Add ${n} ${n === 1 ? "person" : "people"}`; };
  const blank = (name, x = {}) => ({ id: uid(), name: name.slice(0, 60), tel: "", c: COL[S.people.length % COL.length], photo: "", every: 30, added: ymd(today()), last: "", hush: "", notes: [], ...x });
  async function addPicked() {
    const sel = pend.filter(c => c.on), fresh = [], had = []; $("pok").disabled = true; $("pok").textContent = "Adding";
    for (const c of sel) { if (S.people.some(p => p.name.toLowerCase() === c.name.toLowerCase() || (c.tel && p.tel === c.tel))) { had.push(c); continue; } fresh.push({ c, photo: c.photo ? await shrink("data:image/jpeg;base64," + c.photo.replace(/\s/g, "")) : "" }); }
    if (change(() => fresh.forEach(({ c, photo }) => S.people.push(blank(c.name, { tel: c.tel, photo, notes: c.bday ? [{ k: "date", t: "Birthday", d: c.bday, y: 1 }] : [] }))))) { pend = []; tab = "home"; close(); scrollTo(0, 0); toast(`Added ${fresh.length}${had.length ? `, ${had.length} already here` : ""}. Drag your closest to the centre`); } else pickN();
  }
  let ph = null;
  function edit(p) {
    ph = p ? p.photo : ""; cur = p ? p.id : null; const b = p?.notes.find(n => n.k === "date" && n.y && n.t === "Birthday");
    open(`<form class="form" data-f="person"><h3>${p ? "Edit" : "New person"}</h3><div class="row"><span id="pv">${p ? av(p) : '<span class="av l" style="--c:#3a3a42">+</span>'}</span><label class="btn g" for="pf" style="color:var(--ink);font-size:15px;display:inline-flex">Photo</label><input type="file" id="pf" accept="image/*"></div><label>Name<input id="pn" required maxlength="60" autocomplete="off" value="${esc(p?.name)}"></label><label>WhatsApp number, if you like<input id="pt" type="tel" autocomplete="off" value="${p?.tel ? "+" + p.tel : ""}"></label><label>Birthday, if you like<input id="pb" type="date" value="${b ? b.d : ""}"></label><div class="row"><button class="btn">${p ? "Save" : "Add"}</button>${p ? '<button type="button" class="pill" data-del>Remove from Circle</button>' : ""}</div></form>`, "edit");
    if (!p) $("pn").focus();
  }
  function saveEdit() {
    const name = $("pn").value.trim(); if (!name) return; const tel = phone($("pt").value), bd = $("pb").value; let id = cur;
    const ok = change(() => { let p = id && find(id); if (!p) { p = blank(name); S.people.push(p); id = p.id; } p.name = name; p.tel = tel; p.photo = okPhoto(ph); const i = p.notes.findIndex(n => n.k === "date" && n.y && n.t === "Birthday"); if (i >= 0) p.notes.splice(i, 1); if (isDay(bd)) p.notes.push({ k: "date", t: "Birthday", d: bd, y: 1 }); });
    if (ok) { view = ""; person(find(id)); }
  }

  // ---------- settings ----------
  const WEEK = () => { const d = day((7 - today().getDay()) % 7 || 7), f = ymd(d).replace(/-/g, ""); return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent("Open Circle: who needs a hello?")}&dates=${f}T110000/${f}T111000&recur=RRULE:FREQ%3DWEEKLY&details=${encodeURIComponent(location.origin + location.pathname)}`; };
  const settings = () => open(`<div class="pad"><h3>Settings</h3><section class="sec"><h3>Weekly nudge</h3><p class="m">Circle can't notify you while it's closed yet. This puts a Sunday 11 AM reminder in Google Calendar.</p><a class="btn g" style="margin-top:12px" target="_blank" rel="noopener" href="${esc(WEEK())}">Add to Google Calendar</a></section><section class="sec"><h3>Backup</h3><p class="m">Your people live only on this phone. Save a backup to Files or iCloud Drive now and then. Restoring replaces what's here.</p><div class="row" style="margin-top:12px;flex-wrap:wrap"><button class="btn g" data-exp>Save a backup</button><label class="btn g" for="impf">Restore</label><input type="file" id="impf" accept="application/json,.json"></div><p class="m" id="smsg" role="status" style="margin-top:12px"></p></section></div>`, "set");
  async function backup() {
    const blob = new Blob([JSON.stringify({ app: "circle", ...S })], { type: "application/json" }), file = new File([blob], `circle-backup-${ymd(new Date())}.json`, { type: "application/json" });
    try { if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] }); else { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = file.name; a.click(); } $("smsg").textContent = "Backup ready."; } catch { if ($("smsg")) $("smsg").textContent = "Backup cancelled."; }
  }

  // ---------- events ----------
  const spoke = p => { p.last = p.hush = ymd(today()); p.notes = p.notes.filter(n => !(n.k === "date" && !n.y && until(at(n.d)) < 0)); };
  const move = (p, ev) => p.every === ev ? draw() : change(() => { find(p.id).every = ev; }, `${p.name}: ${EV[ev][1].toLowerCase()}`, () => cur && find(cur) && person(find(cur)));
  const again = () => cur && find(cur) && person(find(cur));
  let held = null, dragged = false, ht;
  document.addEventListener("click", e => {
    if (e.target.id === "scrim") return close();
    const b = e.target.closest("button,a,[data-you],[data-ed]"); if (!b) return; const d = b.dataset;
    if (dragged) { dragged = false; return; }
    if (d.tab) { if (tab === d.tab && !b.classList.contains("more")) scrollTo({ top: 0, behavior: "smooth" }); else { tab = d.tab; q = ""; seg = "all"; draw(); scrollTo(0, 0); } unstick(); }
    else if ("undo" in d) { const u = undo; undo = null; $("toast").hidden = true; u?.(); } else if ("close" in d) close();
    else if ("you" in d) you(); else if (d.p) { const p = find(d.p); if (p) person(p); }
    else if (d.wa) { const p = find(d.wa); setTimeout(() => { close(); change(() => spoke(find(p.id)), `In touch with ${p.name}`); jot(find(p.id), `Did ${p.name.split(" ")[0]} tell you anything?`); }, 400); }
    else if (d.spoke) { const id = d.spoke, was = view; change(() => spoke(find(id)), `Spoke to ${find(id).name} today`, again); if (was === "person") person(find(id)); }
    else if (d.later) change(() => { find(d.later).hush = ymd(day(2)); }, "I'll bring it back in 3 days");
    else if ("add" in d) jot(find(d.add)); else if (d.who) { ctx = find(d.who); sorted(); }
    else if ("save" in d) { const { p, out } = parse($("tx").value, ctx); if (!p || !out.length) return; if (change(() => { const x = find(p.id); x.notes.push(...out); if (out.some(n => n.k === "met")) x.last = x.hush = ymd(today()); }, `Saved for ${p.name}`)) { const t = $("toast").innerHTML; close(); $("toast").innerHTML = t; } }
    else if (d.tick) { const p = find(cur), x = +d.tick, n = p.notes[x]; change(() => { if (n.k === "gift") n.done = 1; else p.notes.splice(x, 1); }, n.k === "gift" ? "Marked as given" : n.k === "ask" ? "Done" : "Removed", again); person(find(cur)); }
    else if (d.told) { change(() => { S.mind.find(m => m.id === d.told).told.push(cur); }, `Told ${find(cur).name.split(" ")[0]}`, again); person(find(cur)); }
    else if (d.unmind) { change(() => { S.mind = S.mind.filter(m => m.id !== d.unmind); }, "Removed", you); you(); }
    else if (d.ev) { move(find(cur), +d.ev); person(find(cur)); } else if (d.seg) { seg = d.seg; draw(); }
    else if (d.ed) { const n = find(cur).notes[+d.ed], i = document.createElement("input"); i.value = n.t; i.maxLength = 200; i.dataset.w = d.ed; i.setAttribute("aria-label", "Edit note"); b.replaceWith(i); i.focus(); }
    else if (d.edit) edit(find(d.edit)); else if ("new" in d) edit(null); else if ("more" in d) more(); else if ("imp" in d) importer(); else if ("set" in d) settings(); else if ("exp" in d) backup();
    else if (d.c) { const c = pend[+d.c]; c.on = !c.on; b.setAttribute("aria-pressed", c.on); pickN(); } else if ("impok" in d) addPicked();
    else if ("del" in d) { if (!d.sure) { d.sure = 1; b.textContent = "Tap again to remove"; return; } const id = cur, nm = find(id).name; change(() => { S.people = S.people.filter(p => p.id !== id); }, `${nm} removed`); close(); }
  });
  document.addEventListener("focusout", e => { const w = e.target.dataset?.w; if (w == null || !cur) return; const n = find(cur).notes[+w], t = e.target.value.trim(); if (t && n && t !== n.t) change(() => { n.t = t; }); setTimeout(() => { if (view === "person" && !document.activeElement?.matches("#sheet input")) again(); }, 120); });
  document.addEventListener("input", e => { const t = e.target; if (t.id === "q") { q = t.value; $("list").innerHTML = list(); } if (t.id === "tx") sorted(); if (t.id === "pq") $("pl").innerHTML = picks(t.value); });
  document.addEventListener("submit", e => {
    e.preventDefault(); const k = e.target.dataset.f; if (k === "person") return saveEdit();
    const i = $("in-" + k), t = cap1(i?.value.trim() || ""); if (!t) return;
    if (k === "mind") { change(() => S.mind.push({ id: uid(), t, added: ymd(today()), told: [] })); you(); }
    else { const dd = k === "date" ? $("in-day").value : ""; if (k === "date" && !isDay(dd)) return $("in-day").focus(); change(() => find(cur).notes.push({ k, t, ...(dd ? { d: dd, ...(/birthday|anniversary/i.test(t) ? { y: 1 } : {}) } : {}) })); again(); }
    $("in-" + k)?.focus();
  });
  document.addEventListener("change", async e => {
    const f = e.target.files?.[0]; if (!f) return;
    if (e.target.id === "vcf") { $("imsg").textContent = "Reading"; try { pend = vcards(await f.text()); } catch { pend = []; } if (pend.length) { picker(); pickN(); } else if ($("imsg")) $("imsg").textContent = "No contacts found in that file. It should end in .vcf."; }
    else if (e.target.id === "pf") { const u = URL.createObjectURL(f), p = await shrink(u); URL.revokeObjectURL(u); if (p && $("pv")) { ph = p; $("pv").innerHTML = `<span class="av"><img alt="" src="${p}"></span>`; } else toast("Couldn't read that photo"); }
    else if (e.target.id === "impf") { try { const x = JSON.parse(await f.text()); if (x.app !== "circle") throw 0; const n = norm(x); tab = "home"; change(() => { S = n; }); close(); toast(`Restored ${n.people.length} people`); } catch { $("smsg").textContent = "That file isn't a Circle backup."; } }
  });
  document.addEventListener("keydown", e => { if (e.key === "Escape") close(); if (e.target.dataset?.w != null && e.key === "Enter") e.target.blur(); if ((e.key === "Enter" || e.key === " ") && e.target.matches?.("[data-you]")) { e.preventDefault(); you(); } });

  // Hold a face, then drag it to another ring. A plain swipe still scrolls the page.
  const ring = e => { const b = $("orb").getBoundingClientRect(), d = Math.hypot(e.clientX - b.left - b.width / 2, e.clientY - b.top - b.height / 2) / b.width * 100; return d < 26 ? 0 : d < 39 ? 1 : 2; };
  document.addEventListener("pointerdown", e => { const el = e.target.closest(".dot[data-p]"); dragged = false; clearTimeout(ht); if (!el) return; ht = setTimeout(() => { held = el; el.classList.add("lift"); $("orb").classList.add("drag"); }, e.pointerType === "mouse" ? 80 : 220); });
  document.addEventListener("pointermove", e => { if (!held) return; const b = $("orb").getBoundingClientRect(); dragged = true; held.style.left = e.clientX - b.left + "px"; held.style.top = e.clientY - b.top + "px"; [...$("orb").querySelectorAll("i")].forEach((x, i) => x.classList.toggle("on", 2 - i === ring(e))); });
  const drop = e => { clearTimeout(ht); if (!held) return; const p = find(held.dataset.p); held = null; if (dragged && e.type === "pointerup") { move(p, TIER[ring(e)]); setTimeout(() => dragged = false, 60); } else if (dragged) { dragged = false; draw(); } else { $("orb").classList.remove("drag"); document.querySelector(".lift")?.classList.remove("lift"); } };
  addEventListener("pointerup", drop); addEventListener("pointercancel", drop);
  document.addEventListener("touchmove", e => { if (held) e.preventDefault(); }, { passive: false });
  document.addEventListener("contextmenu", e => { if (e.target.closest(".orb")) e.preventDefault(); });

  // iOS Home Screen apps can keep a shortened viewport after the keyboard closes (same fix as Shelf).
  const standalone = navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;
  const typing = () => !!document.activeElement?.matches?.("input,textarea,select");
  function unstickNow() { if (!standalone || typing() || innerHeight >= (innerHeight > innerWidth ? Math.max(screen.height, screen.width) : Math.min(screen.height, screen.width)) - 4) return; const y = scrollY, s = $("sheet"), sy = s.scrollTop, r = document.documentElement; r.style.display = "none"; void r.offsetHeight; r.style.display = ""; scrollTo(0, y); s.scrollTop = sy; }
  function unstick() { setTimeout(unstickNow, 150); setTimeout(unstickNow, 600); }
  document.addEventListener("focusout", unstick); window.visualViewport?.addEventListener("resize", () => { if (!typing()) unstick(); });
  let shown = ymd(today());
  document.addEventListener("visibilitychange", () => { if (document.hidden) return; unstick(); if (shown !== ymd(today())) { shown = ymd(today()); draw(); } });

  draw();
  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
})();
