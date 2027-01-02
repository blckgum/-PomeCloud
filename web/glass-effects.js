// One normalized rounded-rectangle normal map, shared by small lenses only.
(() => {
  const root = document.documentElement;
  const id = "pome-lens";
  function map() {
    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = 64;
    const ctx = canvas.getContext("2d");
    const pixels = ctx.createImageData(128, 64);
    for (let y = 0; y < 64; y++) {
      for (let x = 0; x < 128; x++) {
        const dx = x - Math.max(28, Math.min(99, x));
        const dy = y - Math.max(28, Math.min(35, y));
        const radius = Math.hypot(dx, dy);
        // Sample inward at the rim. Neutral interior preserves detail.
        const weight = -114 * Math.max(0, Math.min(1, (radius - 16) / 12)) ** 2;
        const i = (y * 128 + x) * 4;
        pixels.data[i] = 128 + weight * dx / (radius || 1);
        pixels.data[i + 1] = 128 + weight * dy / (radius || 1);
        pixels.data[i + 3] = 255;
      }
    }
    ctx.putImageData(pixels, 0, 0);
    return canvas.toDataURL();
  }

  function install() {
    if (root.dataset.glass !== "on" || root.dataset.glassLevel !== "3" ||
        root.dataset.transparency === "reduce" ||
        !window.CSS?.supports("backdrop-filter", "url(#pome-lens)") ||
        !window.SVGFEDisplacementMapElement || document.getElementById(id)) return;
    const scale = Number(getComputedStyle(root).getPropertyValue("--glass-refraction"));
    if (!scale) return;
    const defs = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    defs.setAttribute("width", "0");
    defs.setAttribute("height", "0");
    defs.setAttribute("aria-hidden", "true");
    defs.style.position = "absolute";
    // Separate red from cyan by less than half a pixel, only along the rim.
    defs.innerHTML = `<filter id="${id}" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
      <feImage href="${map()}" width="100%" height="100%" preserveAspectRatio="none" result="normal"/>
      <feDisplacementMap in="SourceGraphic" in2="normal" scale="${scale}" xChannelSelector="R" yChannelSelector="G" result="base"/>
      <feDisplacementMap in="SourceGraphic" in2="normal" scale="${scale + .9}" xChannelSelector="R" yChannelSelector="G"/>
      <feColorMatrix values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="red"/>
      <feColorMatrix in="base" values="0 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 1 0"/>
      <feBlend in2="red" mode="screen"/>
    </filter>`;
    document.body.append(defs);
    root.classList.add("has-lens");
  }
  new MutationObserver(install).observe(root, {attributeFilter: ["data-glass", "data-glass-level", "data-transparency"]});
  install();
})();
