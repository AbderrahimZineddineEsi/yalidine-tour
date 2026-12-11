/* Study pack single-page app. Data comes from <script id="data"> (JSON). Hash routing; state in localStorage. */
(function () {
'use strict';
const D = JSON.parse(document.getElementById('data').textContent);
const $ = (s, r) => (r || document).querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const store = {
  get(k, d) { try { const v = localStorage.getItem('sp_' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('sp_' + k, JSON.stringify(v)); } catch (e) {} }
};
const P = D.papers, G = D.glossary, Q = D.quiz;
const byId = {}; P.forEach(p => byId[p.id] = p);
const gBySlug = {}, gByTerm = {};
G.forEach(g => { gBySlug[g.slug] = g; gByTerm[norm(g.term)] = g; (g.aliases || []).forEach(a => { if (!gByTerm[norm(a)]) gByTerm[norm(a)] = g; });
  g.nt = norm(g.term); g.na = (g.aliases || []).map(norm); g.nd = norm(g.short + ' ' + (g.more || ''));
  g.words = Array.from(new Set(norm(g.term + ' ' + g.na.join(' ') + ' ' + g.short).split(/[^a-z0-9*+]+/).filter(Boolean))); });
const days = Array.from(new Set(P.map(p => p.day).filter(d => d))).sort((a, b) => a - b);
const pIdx = id => P.findIndex(p => p.id === id);
const pLink = (id, label) => `<a href="#/paper/${esc(id)}">${esc(label || 'paper ' + id)}</a>`;
const badge = k => `<span class="badge k-${esc(k)}">${esc(k || '')}</span>`;
const view = $('#view');
const read = () => store.get('read', {});

/* ---------- theme ---------- */
function setTheme(t) { document.documentElement.setAttribute('data-theme', t); store.set('theme', t); }
setTheme(store.get('theme', (window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light'));
$('#theme').onclick = () => setTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');

/* ---------- fuzzy-ish search ---------- */
function lev1(a, b) { // true if edit distance <= 1
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, e = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++e > 1) return false;
    if (a.length > b.length) i++; else if (a.length < b.length) j++; else { i++; j++; }
  }
  return e + (a.length - i) + (b.length - j) <= 1;
}
function scoreG(g, toks) {
  let tot = 0;
  for (const t of toks) {
    let s = 0;
    if (g.nt === t) s = 100; else if (g.nt.startsWith(t)) s = 60; else if (g.nt.includes(t)) s = 40;
    else if (g.na.some(a => a === t || a.startsWith(t))) s = 50; else if (g.na.some(a => a.includes(t))) s = 30;
    else if (g.nd.includes(t)) s = 10;
    else if (t.length >= 4 && g.words.some(w => lev1(t, w) || lev1(t, w.slice(0, t.length)))) s = 5;
    if (!s) return 0; tot += s;
  }
  return tot;
}
const toks = q => norm(q).split(/\s+/).filter(Boolean);
function searchG(q) { const t = toks(q); if (!t.length) return G.slice(); return G.map(g => [scoreG(g, t), g]).filter(x => x[0]).sort((a, b) => b[0] - a[0]).map(x => x[1]); }
function searchP(q) { const t = toks(q); return P.filter(p => { const h = norm([p.id, p.title, p.short, p.authors, p.year].join(' ')); return t.length && t.every(x => h.includes(x)); }); }

const si = $('#gsearch'), sres = $('#sres');
si.addEventListener('input', () => {
  const q = si.value.trim(); if (!q) { sres.style.display = 'none'; return; }
  const ps = searchP(q).slice(0, 4), gs = searchG(q).slice(0, 6);
  sres.innerHTML = ps.map(p => `<a href="#/paper/${esc(p.id)}">${esc(p.id)} · ${esc(p.short || p.title)}<br><small>paper</small></a>`).join('') +
    gs.map(g => `<a href="#/glossary/${esc(g.slug)}">${esc(g.term)}<br><small>${esc(g.short)}</small></a>`).join('') || '<a>No match</a>';
  sres.style.display = 'block';
});
si.addEventListener('keydown', e => { if (e.key === 'Enter') { const a = sres.querySelector('a[href]'); if (a) { location.hash = a.getAttribute('href'); } sres.style.display = 'none'; si.blur(); } });
document.addEventListener('click', e => { if (!e.target.closest('.sw')) sres.style.display = 'none'; else if (e.target.closest('#sres a')) { sres.style.display = 'none'; si.value = ''; } });

/* ---------- glossary tooltips ---------- */
const tip = $('#tip');
function showTip(a) {
  const g = gBySlug[a.dataset.g]; if (!g) return;
  tip.innerHTML = `<b>${esc(g.term)}</b><br>${esc(g.short)}<br><a href="#/glossary/${esc(g.slug)}">Open entry →</a>`;
  tip.style.display = 'block'; tip.dataset.for = g.slug;
  const r = a.getBoundingClientRect(), w = tip.offsetWidth;
  tip.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left)) + 'px';
  const below = r.bottom + 8 + tip.offsetHeight < window.innerHeight;
  tip.style.top = (below ? r.bottom + 6 : r.top - tip.offsetHeight - 6) + 'px';
}
const hideTip = () => { tip.style.display = 'none'; tip.dataset.for = ''; };
document.addEventListener('mouseover', e => { const a = e.target.closest && e.target.closest('a.gl'); if (a) showTip(a); else if (!e.target.closest('#tip')) hideTip(); });
document.addEventListener('click', e => {
  const a = e.target.closest && e.target.closest('a.gl');
  if (a && matchMedia('(hover: none)').matches && tip.dataset.for !== a.dataset.g) { e.preventDefault(); showTip(a); }
  else if (!a && !e.target.closest('#tip')) hideTip();
}, true);
window.addEventListener('scroll', hideTip, { passive: true });

/* ---------- views ---------- */
function vHome() {
  view.innerHTML = `<div class="actions"><a class="btn pri" href="#/plan">Open the 7-day plan</a><a class="btn" href="#/quiz">Quizzes</a><a class="btn" href="#/glossary">Glossary</a></div>
  <div class="prose">${D.guide || '<p class="warn-box">No READING_GUIDE.md found yet.</p>'}</div>`;
}

function vPlan() {
  const r = read();
  let h = '<h1 class="pt">Study plan</h1>';
  if (!days.length) h += '<p class="warn-box">No papers with a <code>day</code> in their front matter yet.</p>';
  days.forEach(d => {
    const ps = P.filter(p => p.day === d), done = ps.filter(p => r[p.id]).length, mins = ps.reduce((s, p) => s + (+p.read_min || 0), 0);
    h += `<section class="card day"><h2>Day ${d}</h2><div class="meta">${ps.length} items · about ${mins} min reading · ${done}/${ps.length} read</div>
      <div class="bar"><i style="width:${ps.length ? 100 * done / ps.length : 0}%"></i></div>`;
    ps.forEach(p => { h += `<div class="item"><label><input type="checkbox" data-r="${esc(p.id)}" ${r[p.id] ? 'checked' : ''}>
      <span class="t"><a href="#/paper/${esc(p.id)}">${esc(p.id)} · ${esc(p.short || p.title)}</a></span></label>${badge(p.kind)}<span class="m">${p.read_min ? p.read_min + ' min' : ''}</span></div>`; });
    h += `<div class="actions"><a class="btn pri" href="#/quiz/day/${d}">Start Day ${d} quiz</a></div></section>`;
  });
  view.innerHTML = h;
  view.querySelectorAll('input[data-r]').forEach(c => c.onchange = () => { const x = read(); x[c.dataset.r] = c.checked; store.set('read', x); vPlan(); });
}

function vPaper(id) {
  const p = byId[id]; if (!p) return notFound('Paper ' + id + ' not found.');
  const i = pIdx(id), prev = P[i - 1], next = P[i + 1], r = read();
  const meta = [p.authors, p.year, p.venue].filter(Boolean).join(' · ');
  view.innerHTML = `<div class="meta">Paper ${esc(p.id)}${p.day ? ' · Day ' + p.day : ''} ${badge(p.kind)} ${p.read_min ? '· ' + p.read_min + ' min read' : ''}</div>
  <h1 class="pt">${esc(p.title)}</h1><div class="meta">${esc(meta)}</div>
  <div class="actions">${p.pdf_orig ? `<a class="btn" href="${esc(p.pdf_orig)}">Original PDF</a>` : ''}${p.pdf_sum ? `<a class="btn" href="${esc(p.pdf_sum)}">Summary PDF</a>` : ''}
  <a class="btn pri" href="#/quiz/paper/${esc(p.id)}">Quiz this paper</a>
  <label class="btn"><input type="checkbox" id="rd" ${r[p.id] ? 'checked' : ''}> Mark as read</label></div>
  <article class="prose">${p.html}</article>
  <div class="pn"><span>${prev ? `<a class="btn" href="#/paper/${esc(prev.id)}">← ${esc(prev.id)} ${esc(prev.short || '')}</a>` : ''}</span>
  <span>${next ? `<a class="btn" href="#/paper/${esc(next.id)}">${esc(next.id)} ${esc(next.short || '')} →</a>` : ''}</span></div>`;
  $('#rd').onchange = e => { const x = read(); x[p.id] = e.target.checked; store.set('read', x); };
}

function gEntry(g) {
  const own = byId[g.paper];
  const also = (g.used_in || []).map(i => pLink(i, i)).join(', ');
  const see = (g.see_also || []).map(s => { const t = gByTerm[norm(s)]; return t ? `<a href="#/glossary/${esc(t.slug)}">${esc(s)}</a>` : esc(s); }).join(', ');
  return `<div class="card ge" id="g-${esc(g.slug)}"><h3>${esc(g.term)}${g.unplanned ? ' <span class="badge">extra</span>' : ''}</h3>
  ${(g.aliases || []).length ? `<div class="al">also: ${esc(g.aliases.join(', '))}</div>` : ''}
  <p><b>${esc(g.short)}</b></p>${g.more ? `<p>${esc(g.more)}</p>` : ''}
  <div class="meta">${own || g.paper ? 'Introduced in ' + pLink(g.paper, g.paper) : ''}${also ? ' · Also used in ' + also : ''}${see ? '<br>See also: ' + see : ''}</div></div>`;
}
function vGlossary(slug) {
  view.innerHTML = `<h1 class="pt">Glossary</h1><input id="gq" type="search" placeholder="Search terms, aliases, definitions…" style="width:100%" autocomplete="off">
  <div class="az" id="az"></div><div id="gl"></div>`;
  const gl = $('#gl'), az = $('#az'), q = $('#gq');
  const letters = Array.from(new Set(G.map(g => (norm(g.term)[0] || '#').toUpperCase().replace(/[^A-Z]/, '#')))).sort();
  az.innerHTML = letters.map(l => `<a href="#/glossary" data-l="${l}">${l}</a>`).join('');
  const L = g => (norm(g.term)[0] || '#').toUpperCase().replace(/[^A-Z]/, '#');
  function draw() {
    const res = searchG(q.value); let h = '', last = '';
    if (!res.length) h = '<p class="warn-box">No matching term.</p>';
    res.forEach(g => { if (!q.value.trim() && L(g) !== last) { last = L(g); h += `<h2 id="L-${last}" style="scroll-margin-top:5rem">${last}</h2>`; } h += gEntry(g); });
    gl.innerHTML = h;
  }
  draw(); q.oninput = draw;
  az.onclick = e => { const a = e.target.closest('a'); if (!a) return; e.preventDefault(); q.value = ''; draw(); const t = $('#L-' + a.dataset.l); if (t) t.scrollIntoView(); };
  if (slug) { const t = $('#g-' + CSS.escape(slug)); if (t) { t.classList.add('hl'); t.scrollIntoView({ block: 'center' }); } }
}

/* ---------- quiz ---------- */
const lt = () => store.get('lt', {});
function rec(qid, score) {
  const x = lt(), s = x[qid] || { box: 1, wrong: false, n: 0 };
  s.n++; if (score >= 1) { s.box = Math.min(5, s.box + 1); s.wrong = false; } else if (score > 0) { /* partly: box unchanged */ } else { s.box = 1; s.wrong = true; }
  x[qid] = s; store.set('lt', x);
}
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const qDay = q => (byId[q.paper] || {}).day;
function daySession(d) {
  const L = lt(), todayP = P.filter(p => p.day === d);
  const ids = new Set(todayP.map(p => p.id));
  const today = Q.filter(q => ids.has(q.paper)).sort((a, b) => pIdx(a.paper) - pIdx(b.paper));
  const terms = new Set(); todayP.forEach(p => (p.terms || []).forEach(t => terms.add(t)));
  const earlier = Q.filter(q => qDay(q) < d);
  const sc = q => { const s = L[q.id] || { box: 1 }; return (s.wrong ? 4 : 0) + (q.core ? 2 : 0) + ((q.concepts || []).some(c => terms.has(norm(c))) ? 1 : 0) + (5 - s.box) * 0.2 + Math.random() * 0.3; };
  const extra = earlier.map(q => [sc(q), q]).sort((a, b) => b[0] - a[0]).slice(0, Math.ceil(today.length * 0.4)).map(x => Object.assign({ review: true }, x[1]));
  return { title: `Day ${d} quiz`, qs: shuffle(extra).concat(today) };
}
function newSession(parts) {
  const L = lt();
  if (parts[0] === 'day') return daySession(+parts[1]);
  if (parts[0] === 'paper') return { title: 'Quiz: paper ' + parts[1], qs: Q.filter(q => q.paper === parts[1]) };
  if (parts[0] === 'mistakes') return { title: 'Review my mistakes', qs: shuffle(Q.filter(q => (L[q.id] || {}).wrong)) };
  return { title: 'Random mixed review', qs: shuffle(Q).map(q => [(L[q.id] || { box: 0 }).box + Math.random() * 2, q]).sort((a, b) => a[0] - b[0]).slice(0, 15).map(x => x[1]) };
}
let S = null;
function vQuizMenu() {
  const L = lt(), wrong = Q.filter(q => (L[q.id] || {}).wrong).length, boxes = [0, 0, 0, 0, 0, 0];
  Q.forEach(q => { if (L[q.id]) boxes[L[q.id].box]++; });
  let h = `<h1 class="pt">Quizzes</h1><p class="meta">${Q.length} questions · ${Object.keys(L).length} attempted · Leitner boxes 1–5: ${boxes.slice(1).join(' / ')}</p>
  <div class="card"><h3>Day sessions</h3><p>All questions of the day plus about 40% spaced review from earlier days.</p><div class="grid">`;
  days.forEach(d => { const n = Q.filter(q => qDay(q) === d).length; h += `<a class="btn" href="#/quiz/day/${d}">Day ${d}<br><small>${n} questions</small></a>`; });
  h += `</div></div><div class="card"><h3>Other</h3><div class="actions"><a class="btn" href="#/quiz/mistakes">Review my mistakes (${wrong})</a><a class="btn" href="#/quiz/random">Random mixed review</a></div></div>
  <div class="card"><h3>One paper</h3><div class="grid">`;
  P.forEach(p => { const n = Q.filter(q => q.paper === p.id).length; if (n) h += `<a class="btn" href="#/quiz/paper/${esc(p.id)}">${esc(p.id)} · ${esc(p.short || p.title)}<br><small>${n} questions</small></a>`; });
  view.innerHTML = h + '</div></div>';
}
function vQuiz(parts) {
  if (!parts.length) return vQuizMenu();
  S = newSession(parts); S.i = 0; S.res = []; S.parts = parts;
  drawQ();
}
function drawQ() {
  if (!S.qs.length) { view.innerHTML = `<h1 class="pt">${esc(S.title)}</h1><p class="warn-box">No questions available here yet.</p><a class="btn" href="#/quiz">Back</a>`; return; }
  if (S.i >= S.qs.length) return drawEnd();
  const q = S.qs[S.i], p = byId[q.paper];
  let h = `<div class="meta">${esc(S.title)} · question ${S.i + 1} / ${S.qs.length}${q.review ? ' · <span class="badge">review</span>' : ''}</div>
  <div class="bar"><i style="width:${100 * S.i / S.qs.length}%"></i></div><div class="card"><div class="meta">Paper ${esc(q.paper)}${p ? ' · ' + esc(p.short || '') : ''}</div><div class="qtxt">${esc(q.q)}</div>`;
  if (q.type === 'open') h += `<textarea id="ans" placeholder="Write your answer in your own words…"></textarea><div class="actions"><button id="show" class="pri">Show model answer</button></div><div id="fb"></div>`;
  else h += (q.options || []).map((o, k) => `<button class="opt" data-k="${k}">${String.fromCharCode(65 + k)}. ${esc(o)}</button>`).join('') + '<div id="fb"></div>';
  view.innerHTML = h + '</div>';
  const revise = `<a href="#/paper/${esc(q.paper)}" target="_blank" rel="noopener">revise in paper ${esc(q.paper)}</a>`;
  const nextBtn = () => `<div class="actions"><button id="nx" class="pri">${S.i + 1 >= S.qs.length ? 'See results' : 'Next →'}</button></div>`;
  const next = () => { $('#nx').onclick = () => { S.i++; drawQ(); }; };
  if (q.type === 'open') {
    $('#show').onclick = () => {
      $('#show').disabled = true;
      $('#fb').innerHTML = `<div class="fb"><b>Model answer</b><p>${esc(q.model_answer || '(none)')}</p><p>${revise}</p></div>
        <div class="actions"><span>How did you do?</span><button data-s="1">Got it</button><button data-s="0.5">Partly</button><button data-s="0">Missed</button></div>`;
      $('#fb').querySelectorAll('button[data-s]').forEach(b => b.onclick = () => { const s = +b.dataset.s; S.res[S.i] = s; rec(q.id, s); $('#fb').querySelector('.actions').outerHTML = nextBtn(); next(); });
    };
  } else {
    view.querySelectorAll('.opt').forEach(b => b.onclick = () => {
      const k = +b.dataset.k, ok = k === q.answer; S.res[S.i] = ok ? 1 : 0; rec(q.id, ok ? 1 : 0);
      view.querySelectorAll('.opt').forEach(o => { o.disabled = true; if (+o.dataset.k === q.answer) o.classList.add('right'); else if (o === b) o.classList.add('wrong'); });
      $('#fb').innerHTML = `<div class="fb"><b>${ok ? 'Correct.' : 'Not quite.'}</b> ${esc(q.explain || '')}<br>${revise}</div>` + nextBtn(); next();
    });
  }
}
function drawEnd() {
  const n = S.qs.length, sc = S.res.reduce((a, b) => a + (b || 0), 0), bad = S.qs.filter((q, i) => (S.res[i] || 0) < 1);
  const byP = {}; bad.forEach(q => { (byP[q.paper] = byP[q.paper] || new Set()); (q.concepts || []).forEach(c => byP[q.paper].add(c)); });
  let h = `<h1 class="pt">${esc(S.title)}: done</h1><div class="card"><div class="qtxt">Score: ${sc} / ${n} (${Math.round(100 * sc / n)}%)</div>
  ${bad.length ? '<h3>Concepts to revise</h3><ul>' + Object.keys(byP).map(id => `<li>${pLink(id, 'Paper ' + id + (byId[id] ? ' · ' + (byId[id].short || '') : ''))}: ${Array.from(byP[id]).map(c => { const g = gByTerm[norm(c)]; return g ? `<a href="#/glossary/${esc(g.slug)}">${esc(c)}</a>` : esc(c); }).join(', ') || 'see the summary'}</li>`).join('') + '</ul>' : '<p>Nothing to revise. Well done.</p>'}
  <div class="actions"><button id="again" class="pri">Do it again</button><a class="btn" href="#/quiz">Quiz menu</a><a class="btn" href="#/plan">Plan</a></div></div>`;
  view.innerHTML = h; $('#again').onclick = () => vQuiz(S.parts);
}

function notFound(m) { view.innerHTML = `<p class="warn-box">${esc(m || 'Page not found.')}</p><a class="btn" href="#/">Home</a>`; }

/* ---------- router ---------- */
function route() {
  hideTip();
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  const top = parts[0] || 'home';
  document.querySelectorAll('header nav a').forEach(a => a.classList.toggle('on', a.dataset.r === top));
  try {
    if (top === 'home') vHome(); else if (top === 'plan') vPlan(); else if (top === 'paper') vPaper(parts[1]);
    else if (top === 'quiz') vQuiz(parts.slice(1)); else if (top === 'glossary') vGlossary(parts[1]); else notFound();
  } catch (e) { view.innerHTML = '<p class="warn-box">Something went wrong: ' + esc(e.message) + '</p>'; console.error(e); }
  if (top !== 'glossary') window.scrollTo(0, 0);
}
window.addEventListener('hashchange', route);
route();
})();
