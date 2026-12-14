(() => {
  "use strict";

  // Showcase lives on Cloudflare only: GitHub Pages skips it (see _config.yml),
  // so remove its nav links there instead of linking to a 404.
  if (location.hostname.endsWith("github.io")) {
    document.querySelectorAll('a[href^="/showcase"]').forEach((a) => {
      (a.closest("li") || a).remove();
    });
  }

  // Mobile menu
  const toggle = document.querySelector(".nav-toggle");
  const links = document.getElementById("nav-links");
  if (toggle && links) {
    toggle.addEventListener("click", () => {
      const open = links.classList.toggle("open");
      toggle.setAttribute("aria-expanded", String(open));
    });
    links.addEventListener("click", (e) => {
      if (e.target.closest("a")) {
        links.classList.remove("open");
        toggle.setAttribute("aria-expanded", "false");
      }
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && links.classList.contains("open")) {
        links.classList.remove("open");
        toggle.setAttribute("aria-expanded", "false");
        toggle.focus();
      }
    });
  }

  // Before / After widget
  const ba = document.querySelector("[data-ba]");
  if (ba) {
    const buttons = ba.querySelectorAll("[data-mode]");
    const panels = ba.querySelectorAll("[data-panel]");
    const setMode = (mode) => {
      buttons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === mode)));
      panels.forEach((p) => { p.hidden = p.dataset.panel !== mode; });
    };
    buttons.forEach((b) => b.addEventListener("click", () => setMode(b.dataset.mode)));
    setMode("before");
  }

  // Reveal on scroll
  const items = document.querySelectorAll(".reveal");
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if ("IntersectionObserver" in window && !reduce) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (en.isIntersecting) { en.target.classList.add("in"); io.unobserve(en.target); }
      });
    }, { threshold: 0.12 });
    items.forEach((el) => io.observe(el));
  } else {
    items.forEach((el) => el.classList.add("in"));
  }

  // Footer year
  const y = document.getElementById("year");
  if (y) y.textContent = new Date().getFullYear();
})();
