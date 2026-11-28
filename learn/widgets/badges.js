/**
 * LIVE / RECORDED badge builders and KaTeX formula rendering helpers.
 */

export function makeBadge({ kind, text, detail = "" }) {
  const el = document.createElement("span");
  const isLive = kind === "live";
  el.className = `data-badge ${isLive ? "live" : "recorded"}`;
  el.setAttribute("role", "status");

  const dot = document.createElement("span");
  dot.className = "badge-dot";
  dot.setAttribute("aria-hidden", "true");

  const tag = document.createElement("span");
  tag.className = "badge-tag";
  tag.textContent = isLive ? "LIVE" : "RECORDED";

  const body = document.createElement("span");
  body.textContent = detail ? `${text} · ${detail}` : text;

  el.append(dot, tag, body);
  return el;
}

export function badgeHTML({ kind, text, detail = "" }) {
  return makeBadge({ kind, text, detail }).outerHTML;
}

export function renderMathIn(rootEl) {
  if (!window.katex || !rootEl) return;
  const nodes = rootEl.querySelectorAll("[data-tex]");
  for (const node of nodes) {
    const tex = node.getAttribute("data-tex") || "";
    const displayMode = node.getAttribute("data-display") === "true";
    try {
      window.katex.render(tex, node, { displayMode, throwOnError: false });
    } catch {
      node.textContent = tex;
    }
  }
  if (typeof window.renderMathInElement === "function") {
    window.renderMathInElement(rootEl, {
      delimiters: [
        { left: "$$", right: "$$", display: true },
        { left: "$", right: "$", display: false },
      ],
      throwOnError: false,
      ignoredTags: ["script", "noscript", "style", "textarea", "pre", "code"],
    });
  }
}

export function termLink(termId, label) {
  return `<dfn class="term" tabindex="0" data-term="${termId}">${label}</dfn>`;
}
