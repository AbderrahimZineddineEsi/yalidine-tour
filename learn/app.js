/**
 * Main controller for the "Learn this project" interactive teaching site.
 */

import { GLOSSARY } from "./glossary.js";
import { CHAPTER_0_META, renderProjectMapAndCh0 } from "./chapters/00_overview.js";
import { CHAPTER_1_META, renderChapter1 } from "./chapters/01_problem.js";
import { CHAPTER_2_META, renderChapter2 } from "./chapters/02_data.js";
import { CHAPTER_3_META, renderChapter3 } from "./chapters/03_eta.js";
import { CHAPTER_4_META, renderChapter4 } from "./chapters/04_ga.js";
import { CHAPTER_5_META, renderChapter5 } from "./chapters/05_local_search.js";
import { CHAPTER_6_META, renderChapter6 } from "./chapters/06_tuning.js";
import { CHAPTER_7_META, renderChapter7 } from "./chapters/07_nsga2.js";
import { CHAPTER_8_META, renderChapter8 } from "./chapters/08_bounds_ref.js";
import { CHAPTER_9_META, renderChapter9 } from "./chapters/09_statistics.js";
import { CHAPTER_10_META, renderChapter10 } from "./chapters/10_defense.js";
import { APPENDIX_META, renderAppendix } from "./chapters/11_appendix.js";
import { initGlossaryUI } from "./widgets/glossary.js";

const STORAGE_DONE = "learn_atsp_done_sections";
const STORAGE_LAST = "learn_atsp_last_section";
const STORAGE_THEME = "learn_atsp_theme";

const UPCOMING_MILESTONES = [];

function loadDoneSet() {
  try {
    const raw = localStorage.getItem(STORAGE_DONE);
    return new Set(raw ? JSON.parse(raw) : []);
  } catch {
    return new Set();
  }
}

function saveDoneSet(set) {
  try {
    localStorage.setItem(STORAGE_DONE, JSON.stringify([...set]));
  } catch {
    // ignore storage quota errors
  }
}

function initTheme() {
  const saved = localStorage.getItem(STORAGE_THEME) || "dark";
  document.documentElement.setAttribute("data-theme", saved);
  const btn = document.getElementById("btnThemeToggle");
  const updateIcon = () => {
    const cur = document.documentElement.getAttribute("data-theme");
    btn.textContent = cur === "dark" ? "☀" : "☾";
    btn.title = cur === "dark" ? "Switch to light theme" : "Switch to dark theme";
  };
  updateIcon();
  btn.addEventListener("click", () => {
    const cur = document.documentElement.getAttribute("data-theme");
    const next = cur === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    localStorage.setItem(STORAGE_THEME, next);
    updateIcon();
    window.dispatchEvent(new CustomEvent("themechange", { detail: { theme: next } }));
  });
}

function buildTOC(chapters, doneSet, navTo) {
  const tocNav = document.getElementById("tocNav");
  tocNav.innerHTML = "";

  const topGroup = document.createElement("div");
  topGroup.className = "toc-group";
  topGroup.innerHTML = `<a class="toc-chapter-link" href="#project-map"><span>Map of the Project</span></a>`;
  tocNav.appendChild(topGroup);

  for (const ch of chapters) {
    const group = document.createElement("div");
    group.className = "toc-group";
    const chLink = document.createElement("a");
    chLink.className = "toc-chapter-link";
    chLink.href = `#${ch.id}`;
    chLink.innerHTML = `<span>${ch.title}</span>`;
    group.appendChild(chLink);

    const ul = document.createElement("ul");
    ul.className = "toc-sections";
    for (const sec of ch.sections) {
      const li = document.createElement("li");
      const a = document.createElement("a");
      a.className = "toc-section-link";
      a.href = `#${sec.id}`;
      a.setAttribute("data-toc-id", sec.id);
      const isDone = doneSet.has(sec.id);
      a.innerHTML = `<span>${sec.title}</span><span class="toc-check" data-toc-check="${sec.id}" ${isDone ? "" : "hidden"}>✓</span>`;
      a.addEventListener("click", () => closeMobileSidebar());
      li.appendChild(a);
      ul.appendChild(li);
    }
    group.appendChild(ul);
    tocNav.appendChild(group);
  }

  // Upcoming chapters (hidden once all chapters are complete)
  if (UPCOMING_MILESTONES.length) {
    const upcomingGroup = document.createElement("div");
    upcomingGroup.className = "toc-group";
    upcomingGroup.innerHTML = `<div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:var(--text-muted);padding:6px 8px 4px">Upcoming Modules</div>`;
    for (const up of UPCOMING_MILESTONES) {
      const a = document.createElement("a");
      a.className = "toc-chapter-link upcoming";
      a.href = `#${up.id}`;
      a.innerHTML = `<span>${up.chapters.split("&")[0].trim()}…</span><span class="toc-milestone-tag">${up.badge}</span>`;
      a.addEventListener("click", (e) => {
        e.preventDefault();
        closeMobileSidebar();
        navTo(up.id);
      });
      upcomingGroup.appendChild(a);
    }
    tocNav.appendChild(upcomingGroup);
  }
}

function closeMobileSidebar() {
  const sb = document.getElementById("sidebar");
  const bd = document.getElementById("sidebarBackdrop");
  const btn = document.getElementById("btnSidebarToggle");
  sb.classList.remove("open");
  bd.hidden = true;
  btn?.setAttribute("aria-expanded", "false");
}

function initMobileSidebar() {
  const sb = document.getElementById("sidebar");
  const bd = document.getElementById("sidebarBackdrop");
  const btn = document.getElementById("btnSidebarToggle");
  btn?.addEventListener("click", () => {
    const open = sb.classList.toggle("open");
    bd.hidden = !open;
    btn.setAttribute("aria-expanded", String(open));
  });
  bd?.addEventListener("click", closeMobileSidebar);
}

function initSearch(allSections, glossaryUI, navTo) {
  const input = document.getElementById("searchInput");
  const dropdown = document.getElementById("searchResults");

  function renderResults(q) {
    const query = q.trim().toLowerCase();
    if (!query) {
      dropdown.hidden = true;
      dropdown.innerHTML = "";
      return;
    }
    const matches = [];
    for (const s of allSections) {
      if (s.title.toLowerCase().includes(query) || s.chapterTitle.toLowerCase().includes(query)) {
        matches.push({ kind: "Section", title: s.title, sub: s.chapterTitle, action: () => navTo(s.id) });
      }
    }
    for (const g of GLOSSARY) {
      if (
        g.term.toLowerCase().includes(query) ||
        g.short.toLowerCase().includes(query) ||
        g.aliases.some((a) => a.toLowerCase().includes(query))
      ) {
        matches.push({ kind: "Glossary", title: g.term, sub: g.short, action: () => glossaryUI.openGlossary(g.id) });
      }
    }

    if (!matches.length) {
      dropdown.innerHTML = `<div class="search-item"><span class="search-item-sub">No matching sections or glossary terms.</span></div>`;
      dropdown.hidden = false;
      return;
    }

    dropdown.innerHTML = "";
    for (const m of matches.slice(0, 10)) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "search-item";
      btn.innerHTML = `
        <span class="search-item-kind">${m.kind}</span>
        <span class="search-item-title">${m.title}</span>
        <span class="search-item-sub">${m.sub}</span>
      `;
      btn.addEventListener("click", () => {
        dropdown.hidden = true;
        input.value = "";
        m.action();
      });
      dropdown.appendChild(btn);
    }
    dropdown.hidden = false;
  }

  input.addEventListener("input", () => renderResults(input.value));
  document.addEventListener("click", (e) => {
    if (!e.target.closest(".search-wrap")) dropdown.hidden = true;
  });
}

function renderUpcomingRoadmap(root) {
  const sec = document.createElement("section");
  sec.id = "upcoming-chapters";
  sec.className = "lesson-section";
  sec.innerHTML = `
    <div class="section-head">
      <h3>Upcoming Milestones Roadmap</h3>
      <span class="toc-milestone-tag">Milestones 2–5</span>
    </div>
    <p style="color:var(--text-secondary)">
      This Milestone 1 release covers the teaching framework, live Python backend, and Chapters 0–1.
      The remaining chapters plug into this exact shell across Milestones 2–5:
    </p>
    <div class="roadmap-grid">
      ${UPCOMING_MILESTONES.map(
        (m) => `
        <article id="${m.id}" class="roadmap-card">
          <span class="toc-milestone-tag">${m.badge}</span>
          <h4>${m.chapters}</h4>
          <p>${m.desc}</p>
        </article>`
      ).join("")}
    </div>
  `;
  root.appendChild(sec);
}

async function boot() {
  initTheme();
  initMobileSidebar();
  const glossaryUI = initGlossaryUI();

  const chapters = [
    CHAPTER_0_META,
    CHAPTER_1_META,
    CHAPTER_2_META,
    CHAPTER_3_META,
    CHAPTER_4_META,
    CHAPTER_5_META,
    CHAPTER_6_META,
    CHAPTER_7_META,
    CHAPTER_8_META,
    CHAPTER_9_META,
    CHAPTER_10_META,
    APPENDIX_META,
  ];
  const allSections = chapters.flatMap((c) => c.sections.map((s) => ({ ...s, chapterTitle: c.title })));
  const doneSet = loadDoneSet();

  const navTo = (targetId) => {
    const el = document.getElementById(targetId);
    if (!el) return;
    history.replaceState(null, "", `#${targetId}`);
    el.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  function syncProgressUI() {
    const doneCount = allSections.filter((s) => doneSet.has(s.id)).length;
    const total = allSections.length;
    document.getElementById("progressText").textContent = `${doneCount} / ${total}`;
    document.getElementById("progressFill").style.width = `${total ? (doneCount / total) * 100 : 0}%`;

    for (const s of allSections) {
      const done = doneSet.has(s.id);
      const chk = document.querySelector(`[data-toc-check="${s.id}"]`);
      if (chk) chk.hidden = !done;
      const pill = document.querySelector(`[data-done-pill="${s.id}"]`);
      if (pill) {
        pill.textContent = done ? "✓ Completed" : "In progress";
        pill.classList.toggle("done", done);
      }
    }
  }

  function markDone(sectionId) {
    if (!doneSet.has(sectionId)) {
      doneSet.add(sectionId);
      saveDoneSet(doneSet);
      syncProgressUI();
    }
  }

  buildTOC(chapters, doneSet, navTo);
  initSearch(allSections, glossaryUI, navTo);

  document.getElementById("btnContinue").addEventListener("click", () => {
    const last = localStorage.getItem(STORAGE_LAST) || "ch1-scenario";
    navTo(last);
  });

  const root = document.getElementById("contentRoot");
  try {
    const [health, instance, source_comparison, reference_comparison, analysis_30runs, eta_model_metrics, tuning_summary] =
      await Promise.all([
        fetch("/api/health").then((r) => r.json()),
        fetch("/api/instance?subset=all").then((r) => r.json()),
        fetch("/api/recorded/source_comparison").then((r) => r.json()),
        fetch("/api/recorded/reference_comparison").then((r) => r.json()),
        fetch("/api/recorded/analysis_30runs").then((r) => r.json()),
        fetch("/api/recorded/eta_model_metrics").then((r) => r.json()),
        fetch("/api/recorded/tuning_summary").then((r) => r.json()),
      ]);

    const jitChip = document.getElementById("jitStatusChip");
    if (jitChip && health?.jit_warmed) {
      jitChip.textContent = `JIT warm (${health.jit_warmup_s}s)`;
    }

    root.innerHTML = "";
    const ctx = {
      health,
      instance,
      recorded: { source_comparison, reference_comparison, analysis_30runs, eta_model_metrics, tuning_summary },
      markDone,
      navTo,
    };

    renderProjectMapAndCh0(root, ctx);
    renderChapter1(root, ctx);
    renderChapter2(root, ctx);
    renderChapter3(root, ctx);
    renderChapter4(root, ctx);
    renderChapter5(root, ctx);
    renderChapter6(root, ctx);
    renderChapter7(root, ctx);
    renderChapter8(root, ctx);
    renderChapter9(root, ctx);
    renderChapter10(root, ctx);
    renderAppendix(root, ctx);
    syncProgressUI();

    // Scrollspy over all section anchors
    const trackedIds = new Set(allSections.map((s) => s.id));
    const obs = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && trackedIds.has(entry.target.id)) {
            const id = entry.target.id;
            localStorage.setItem(STORAGE_LAST, id);
            document.querySelectorAll(".toc-section-link").forEach((link) => {
              link.classList.toggle("active", link.getAttribute("data-toc-id") === id);
            });
          }
        }
      },
      { rootMargin: "-20% 0px -65% 0px", threshold: 0.01 }
    );
    for (const s of allSections) {
      const el = document.getElementById(s.id);
      if (el) obs.observe(el);
    }

    if (location.hash) {
      const id = location.hash.slice(1);
      setTimeout(() => document.getElementById(id)?.scrollIntoView({ block: "start" }), 60);
    }
  } catch (err) {
    const esc = (t) => String(t).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
    root.innerHTML = `<div class="loading-card">
      <p style="color:var(--danger-text)"><strong>The learning site needs its local Python server.</strong></p>
      <p>Every widget runs the project's real code (<code>src/tsp/</code>) on the real data, so this page cannot work as a plain static file.</p>
      <p>From the project folder run:</p>
      <pre style="text-align:left;display:inline-block;padding:10px 14px;border-radius:8px;background:rgba(148,163,184,0.12)">uv sync
uv run python scripts/serve_all.py</pre>
      <p style="opacity:.7;font-size:12px">Details: ${esc(err.message)}</p></div>`;
  }
}

fetch("/api/config")
  .then((r) => (r.ok ? r.json() : null))
  .then((cfg) => {
    const a = document.getElementById("linkDashboard");
    if (a) a.href = `${location.protocol}//${location.hostname}:${cfg?.ui_port || 8765}/`;
  })
  .catch(() => {});

boot();
