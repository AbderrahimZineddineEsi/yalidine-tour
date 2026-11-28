/**
 * Glossary hover/focus tooltip binder and searchable Glossary modal.
 */

import { GLOSSARY, GLOSSARY_BY_ID } from "../glossary.js";

export function initGlossaryUI() {
  const tooltip = document.getElementById("glossaryTooltip");
  const modal = document.getElementById("glossaryModal");
  const listEl = document.getElementById("glossaryList");
  const filterInput = document.getElementById("glossaryFilterInput");
  const btnOpen = document.getElementById("btnOpenGlossary");
  const btnClose = document.getElementById("btnCloseGlossary");

  let activeTarget = null;

  function showTooltip(target) {
    const id = target.getAttribute("data-term");
    const entry = GLOSSARY_BY_ID[id];
    if (!entry) return;
    activeTarget = target;
    tooltip.innerHTML = `<strong>${entry.term}</strong><div>${entry.short}</div><div style="margin-top:4px;font-size:11.5px;color:var(--text-muted)">Click to open full glossary</div>`;
    tooltip.hidden = false;
    const rect = target.getBoundingClientRect();
    const tw = Math.min(310, window.innerWidth - 24);
    let left = rect.left;
    if (left + tw > window.innerWidth - 12) left = window.innerWidth - tw - 12;
    if (left < 12) left = 12;
    let top = rect.bottom + 8;
    if (top + 120 > window.innerHeight) {
      top = Math.max(12, rect.top - 110);
    }
    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${top}px`;
  }

  function hideTooltip() {
    activeTarget = null;
    tooltip.hidden = true;
  }

  function renderGlossaryList(query = "", highlightId = null) {
    const q = query.trim().toLowerCase();
    const filtered = GLOSSARY.filter(
      (g) =>
        !q ||
        g.term.toLowerCase().includes(q) ||
        g.short.toLowerCase().includes(q) ||
        g.detail.toLowerCase().includes(q) ||
        g.aliases.some((a) => a.toLowerCase().includes(q))
    );
    if (!filtered.length) {
      listEl.innerHTML = `<p style="color:var(--text-muted)">No glossary entries match "${query}".</p>`;
      return;
    }
    listEl.innerHTML = filtered
      .map(
        (g) => `
      <article class="glossary-entry" id="gloss-${g.id}" style="${
          highlightId === g.id ? "border-color: var(--accent); background: var(--accent-soft);" : ""
        }">
        <h4>${g.term}</h4>
        <p><strong>In one line:</strong> ${g.short}</p>
        <p style="margin-top:4px">${g.detail}</p>
      </article>`
      )
      .join("");
    if (highlightId) {
      const target = document.getElementById(`gloss-${highlightId}`);
      target?.scrollIntoView({ block: "nearest" });
    }
  }

  function openGlossary(highlightId = null) {
    hideTooltip();
    filterInput.value = "";
    renderGlossaryList("", highlightId);
    modal.hidden = false;
    filterInput.focus();
  }

  function closeGlossary() {
    modal.hidden = true;
  }

  document.addEventListener("mouseover", (e) => {
    const t = e.target.closest("dfn.term");
    if (t) showTooltip(t);
  });
  document.addEventListener("mouseout", (e) => {
    const t = e.target.closest("dfn.term");
    if (t && t === activeTarget) hideTooltip();
  });
  document.addEventListener("focusin", (e) => {
    const t = e.target.closest("dfn.term");
    if (t) showTooltip(t);
  });
  document.addEventListener("focusout", (e) => {
    const t = e.target.closest("dfn.term");
    if (t && t === activeTarget) hideTooltip();
  });
  document.addEventListener("click", (e) => {
    const t = e.target.closest("dfn.term");
    if (t) {
      e.preventDefault();
      openGlossary(t.getAttribute("data-term"));
    }
  });

  btnOpen?.addEventListener("click", () => openGlossary(null));
  btnClose?.addEventListener("click", closeGlossary);
  modal?.addEventListener("click", (e) => {
    if (e.target === modal) closeGlossary();
  });
  filterInput?.addEventListener("input", () => renderGlossaryList(filterInput.value));
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !modal.hidden) closeGlossary();
  });

  return { openGlossary };
}
