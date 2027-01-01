const pomeMotion = (() => {
  const root = document.documentElement;
  const reduced = () => root.dataset.motion === "reduce" ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function moveCapsule(previous, next) {
    if (!previous || !next || root.dataset.glass !== "on" || reduced()) return;
    const a = previous.getBoundingClientRect();
    if (!a.width) return; // The other navigation is hidden at this breakpoint.
    const b = next.getBoundingClientRect();
    next.style.setProperty("--from-x", (a.x - b.x) + "px");
    next.style.setProperty("--from-y", (a.y - b.y) + "px");
    next.classList.add("slide-lens");
  }

  function page(inner, html, route) {
    const changed = route !== inner.dataset.route;
    inner.dataset.route = route;
    const before = changed ? [] : Array.from(inner.querySelectorAll(".metric-card strong"), el => el.textContent);
    inner.innerHTML = html;
    if (reduced() || !inner.animate) return;
    if (changed) {
      inner.animate([{ opacity: .65, transform: "translateY(5px)" }, { opacity: 1, transform: "none" }],
        { duration: 200, easing: "ease-out" });
    } else {
      inner.querySelectorAll(".metric-card strong").forEach((el, i) => {
        if (before[i] !== el.textContent) el.animate([{opacity: .4}, {opacity: 1}], 160);
      });
    }
  }

  let timer;
  function theme() {
    if (reduced()) return;
    root.classList.add("changing-theme");
    clearTimeout(timer);
    timer = setTimeout(() => root.classList.remove("changing-theme"), 320);
  }
  return { moveCapsule, page, theme, reduced };
})();
