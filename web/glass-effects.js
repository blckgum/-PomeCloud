// One normalized rounded-rectangle normal map, shared by small lenses only.
(() => {
  const root = document.documentElement;
  const id = "pome-lens";
  function map() {
    const canvas = document.createElement("canvas");
    // A wide pill keeps the end caps of a phone toolbar round.
    const width = 256;
    const height = 64;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    const pixels = ctx.createImageData(width, height);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const dx = x - Math.max(28, Math.min(width - 29, x));
        const dy = y - Math.max(28, Math.min(height - 29, y));
        const radius = Math.hypot(dx, dy);
        // The surface is flat inside; its normal turns rapidly at the lip.
        // Bring the outermost samples back to neutral to avoid a clipped fringe.
        const t = Math.max(0, Math.min(1, (radius - 17) / 11));
        const slope = t * t * (3 - 2 * t);
        const weight = -118 * slope * Math.min(1, Math.max(0, 29 - radius));
        const i = (y * width + x) * 4;
        pixels.data[i] = 128 + weight * dx / (radius || 1);
        pixels.data[i + 1] = 128 + weight * dy / (radius || 1);
        pixels.data[i + 3] = 255;
      }
    }
    ctx.putImageData(pixels, 0, 0);
    return canvas.toDataURL();
  }

  function install() {
    if (root.dataset.glass !== "on" || !["2", "3", "4"].includes(root.dataset.glassLevel) ||
        root.dataset.transparency === "reduce" ||
        !window.CSS?.supports("backdrop-filter", "url(#pome-lens)") ||
        !window.SVGFEDisplacementMapElement) return;
    const scale = Number(getComputedStyle(root).getPropertyValue("--glass-refraction"));
    if (!scale) return;
    const current = document.getElementById(id);
    if (current) {
      current.querySelectorAll("feDisplacementMap").forEach((node, i) =>
        node.setAttribute("scale", String(scale + i * .9)));
      return;
    }
    const normal = map();
    if (!normal) return;
    const defs = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    defs.setAttribute("width", "0");
    defs.setAttribute("height", "0");
    defs.setAttribute("aria-hidden", "true");
    defs.style.position = "absolute";
    // Separate red from cyan by less than half a pixel, only along the rim.
    defs.innerHTML = `<filter id="${id}" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
      <feImage href="${normal}" width="100%" height="100%" preserveAspectRatio="none" result="normal"/>
      <feDisplacementMap in="SourceGraphic" in2="normal" scale="${scale}" xChannelSelector="R" yChannelSelector="G" result="base"/>
      <feDisplacementMap in="SourceGraphic" in2="normal" scale="${scale + .9}" xChannelSelector="R" yChannelSelector="G"/>
      <feColorMatrix values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="red"/>
      <feColorMatrix in="base" values="0 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 1 0"/>
      <feBlend in2="red" mode="screen"/>
    </filter>`;
    document.body.append(defs);
    root.classList.add("has-lens");
  }
  // A narrow, static highlight at rest. No per-frame filter updates.
  const prefersStill = window.matchMedia("(prefers-reduced-motion: reduce)");
  function reflect(event) {
    const lens = event.target.closest(".glass-sample > div, .daily-seg button.active, .timer-modes, .finder-entry, #site-search, .search-scope button, .search-head label, .metric-card, .quick-tile, .card");
    if (!lens || !["2", "3", "4"].includes(root.dataset.glassLevel) || root.dataset.glass !== "on" ||
        root.dataset.motion === "reduce" || root.dataset.transparency === "reduce" ||
        prefersStill.matches) return;
    if (lens.matches(".card,.metric-card,.quick-tile") && root.dataset.glassLevel !== "4") return;
    const rect = lens.getBoundingClientRect();
    if (!rect.width) return;
    const fraction = (event.clientX - rect.left) / rect.width;
    const x = Math.round(100 * fraction) + "%";
    lens.style.setProperty("--gloss-x", x);
    if (root.dataset.glassLevel === "4") lens.style.setProperty("--shine-x", x);
  }
  document.addEventListener("pointermove", reflect, { passive: true });
  document.addEventListener("pointerdown", reflect, { passive: true });
  new MutationObserver(install).observe(root, {attributeFilter: ["data-glass", "data-glass-level", "data-transparency"]});
  install();
})();
