const pomeMotion = (() => {
  const root = document.documentElement;
  const reduced = () =>
    root.dataset.motion === "reduce" ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const sideReduced = reduced;
  const sideGlassActive = () =>
    root.dataset.glass === "on" && root.dataset.transparency !== "reduce";

  // Kept intact for non-upgraded callers.
  function moveCapsule(previous, next) {
    if (!previous || !next || root.dataset.glass !== "on" || reduced()) return;
    if (next.closest?.(".side-nav, .has-h-pill")) return;
    const a = previous.getBoundingClientRect();
    if (!a.width) return; // The other navigation is hidden at this breakpoint.
    const b = next.getBoundingClientRect();
    next.style.setProperty("--from-x", (a.x - b.x) + "px");
    next.style.setProperty("--from-y", (a.y - b.y) + "px");
    next.classList.add("slide-lens");
  }

  // ---------------- Alpha 守恒三通道物理 RGB 色散液态玻璃滤镜（#hly-kube-pill + 按轨道精确像素 #hly-khp-<slug>） ----------------
  const liquidFilterState = {
    "hly-kp": { baseDisp: 20, dispersion: 0.14, lastScale: -1 },
  };
  const kubeMapCache = new Map();
  const hLastFilterKey = new Map();
  let lastPillKey = "";
  let lastTopbarKey = "";

  function rubberBand(overshoot, maxPull = 16) {
    if (!overshoot) return 0;
    const a = Math.abs(overshoot);
    return Math.sign(overshoot) * maxPull * (1 - Math.exp(-a / (maxPull * 2.1)));
  }

  function isChromiumEngine() {
    const ua = navigator.userAgent || "";
    return /Chrome|Chromium|Edg\//.test(ua) && !/CriOS|FxiOS/.test(ua);
  }

  function generateKubeGlassMaps(w, h, radius, bezel, opts = {}) {
    const maxCw = opts.maxCanvasW || 360;
    const cw = Math.max(48, Math.min(maxCw, Math.round(w)));
    const ch = Math.max(32, Math.min(640, Math.round(h)));
    const sx = cw / Math.max(1, w);
    const sy = ch / Math.max(1, h);
    const r = Math.min(radius, w * 0.49, h * 0.49);
    const bz = Math.max(6, bezel);
    const cacheKey = `${Math.round(w)}x${Math.round(h)}x${cw}x${ch}x${Math.round(bz)}x${opts.minDisp || 20}x${opts.maxDisp || 42}`;
    if (kubeMapCache.has(cacheKey)) {
      const cached = kubeMapCache.get(cacheKey);
      return { ...cached, w: Math.round(w), h: Math.round(h) };
    }
    const ior = opts.ior || 1.5;
    const thickness = bz * (opts.thicknessFactor || 1.45);

    const samples = 192;
    const lut = new Float32Array(samples);
    const heightAt = (x) => {
      const u = Math.max(0, Math.min(1, 1 - x));
      return Math.pow(Math.max(0, 1 - u * u * u * u), 0.25);
    };
    let maxShift = 0.0001;
    for (let i = 0; i < samples; i++) {
      const x = i / (samples - 1);
      const eps = 0.003;
      const slope = (heightAt(x + eps) - heightAt(x - eps)) / (2 * eps);
      const thetaI = Math.atan(slope);
      const sinT = Math.max(-0.999, Math.min(0.999, Math.sin(thetaI) / ior));
      const thetaT = Math.asin(sinT);
      const shift = Math.tan(thetaI - thetaT) * thickness;
      lut[i] = shift;
      if (Math.abs(shift) > maxShift) maxShift = Math.abs(shift);
    }

    const cDisp = document.createElement("canvas");
    const cSpec = document.createElement("canvas");
    cDisp.width = cSpec.width = cw;
    cDisp.height = cSpec.height = ch;

    const ctxD = cDisp.getContext("2d");
    const ctxS = cSpec.getContext("2d");
    const imgD = ctxD.createImageData(cw, ch);
    const imgS = ctxS.createImageData(cw, ch);
    const dD = imgD.data;
    const dS = imgS.data;

    const hx = w * 0.5;
    const hy = h * 0.5;
    const bx = hx - r;
    const by = hy - r;

    for (let y = 0; y < ch; y++) {
      const py = (y + 0.5) / sy - hy;
      const ay = Math.abs(py) - by;
      const qy = Math.max(ay, 0);
      for (let x = 0; x < cw; x++) {
        const px = (x + 0.5) / sx - hx;
        const ax = Math.abs(px) - bx;
        const qx = Math.max(ax, 0);
        const sdf = Math.hypot(qx, qy) + Math.min(Math.max(ax, ay), 0) - r;
        const distInside = -sdf;
        const idx = (y * cw + x) * 4;

        let rx = 0, ry = 0, bevelMaskA = 0;
        if (distInside >= 0 && distInside < bz) {
          const t = distInside / bz;
          const li = Math.min(samples - 1, Math.max(0, Math.round(t * (samples - 1))));
          const normShift = lut[li] / maxShift;
          let nx = 0, ny = 0;
          if (qx > 0 || qy > 0) {
            const len = Math.hypot(qx, qy) || 1;
            nx = (qx / len) * Math.sign(px || 1);
            ny = (qy / len) * Math.sign(py || 1);
          } else if (ax > ay) {
            nx = Math.sign(px || 1);
          } else {
            ny = Math.sign(py || 1);
          }
          rx = -nx * normShift;
          ry = -ny * normShift;

          // 纯曲面边缘微增强遮罩（无黄边/无假彩边/无白雾）
          const maskBand = bz * 0.45;
          if (distInside < maskBand) {
            bevelMaskA = Math.pow(1 - distInside / maskBand, 1.35);
          }
        }

        dD[idx] = Math.max(0, Math.min(255, Math.round(128 + rx * 127)));
        dD[idx + 1] = Math.max(0, Math.min(255, Math.round(128 + ry * 127)));
        dD[idx + 2] = 128;
        dD[idx + 3] = 255;

        dS[idx] = 255;
        dS[idx + 1] = 255;
        dS[idx + 2] = 255;
        dS[idx + 3] = Math.round(bevelMaskA * 255);
      }
    }
    ctxD.putImageData(imgD, 0, 0);
    ctxS.putImageData(imgS, 0, 0);

    const minD = opts.minDisp || 20;
    const maxD = opts.maxDisp || 42;
    const maxDisp = Math.max(minD, Math.min(maxD, Math.round(maxShift)));
    const entry = {
      dispUri: cDisp.toDataURL("image/png"),
      specUri: cSpec.toDataURL("image/png"),
      maxDisp,
      w: Math.round(w),
      h: Math.round(h),
    };
    if (kubeMapCache.size >= 16) {
      const oldest = kubeMapCache.keys().next().value;
      kubeMapCache.delete(oldest);
    }
    kubeMapCache.set(cacheKey, entry);
    return entry;
  }

  function buildKubeFilterMarkup(id, prefix, w, h, maxDisp, opts = {}) {
    const stdDev = opts.stdDev ?? 0;
    const sat = opts.saturate ?? 1.8;
    const disp = opts.dispersion ?? 0.14;
    const pct = opts.percentUnits === true;
    const filterBox = pct
      ? `x="0%" y="0%" width="100%" height="100%"`
      : `filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" x="0" y="0" width="${w}" height="${h}"`;
    const imgBox = pct
      ? `x="0" y="0" width="100%" height="100%"`
      : `x="0" y="0" width="${w}" height="${h}"`;
    const srcStage = stdDev > 0
      ? `<feGaussianBlur in="SourceGraphic" stdDeviation="${stdDev}" result="blurred_source" />`
      : `<feGaussianBlur in="SourceGraphic" stdDeviation="0" result="blurred_source" />`;
    const dR = (maxDisp * (1 - disp)).toFixed(2);
    const dG = maxDisp.toFixed(2);
    const dB = (maxDisp * (1 + disp)).toFixed(2);
    return `<filter id="${id}" ${filterBox} color-interpolation-filters="sRGB">
      ${srcStage}
      <feImage id="${prefix}-disp" ${imgBox} preserveAspectRatio="none" result="displacement_map" />
      <feDisplacementMap id="${prefix}-dmap-r" in="blurred_source" in2="displacement_map" xChannelSelector="R" yChannelSelector="G" result="disp_r" scale="${dR}" />
      <feColorMatrix in="disp_r" type="matrix" values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 0 1" result="r_only" />
      <feDisplacementMap id="${prefix}-dmap-g" in="blurred_source" in2="displacement_map" xChannelSelector="R" yChannelSelector="G" result="disp_g" scale="${dG}" />
      <feColorMatrix in="disp_g" type="matrix" values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 0 1" result="g_only" />
      <feDisplacementMap id="${prefix}-dmap-b" in="blurred_source" in2="displacement_map" xChannelSelector="R" yChannelSelector="G" result="disp_b" scale="${dB}" />
      <feColorMatrix in="disp_b" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 0 1" result="b_only" />
      <feBlend in="r_only" in2="g_only" mode="screen" result="rg_only" />
      <feBlend in="rg_only" in2="b_only" mode="screen" result="rgb_opaque" />
      <feComposite in="rgb_opaque" in2="disp_g" operator="in" result="displaced" />
      <feColorMatrix in="displaced" type="saturate" result="displaced_saturated" values="${sat}" />
      <feImage id="${prefix}-spec" ${imgBox} preserveAspectRatio="none" result="bevel_mask" />
      <feComposite in="displaced_saturated" in2="bevel_mask" operator="in" result="bevel_saturated" />
      <feBlend in="bevel_saturated" in2="displaced" mode="normal" />
    </filter>`;
  }

  function setLiquidFilterScale(prefix, multiplier = 1) {
    const st = liquidFilterState[prefix];
    if (!st) return;
    const nextScale = st.baseDisp * multiplier;
    if (Math.abs(nextScale - st.lastScale) <= 0.25) return;
    st.lastScale = nextScale;
    const disp = st.dispersion || 0;
    const dr = document.getElementById(prefix + "-dmap-r");
    const dg = document.getElementById(prefix + "-dmap-g");
    const db = document.getElementById(prefix + "-dmap-b");
    if (dr) dr.setAttribute("scale", (nextScale * (1 - disp)).toFixed(2));
    if (dg) dg.setAttribute("scale", nextScale.toFixed(2));
    if (db) db.setAttribute("scale", (nextScale * (1 + disp)).toFixed(2));
  }

  function ensurePillFilterMarkup() {
    if (!sideGlassActive() || !document.body || root.dataset.glassLevel === "1") return;
    if (!document.getElementById("hly-liquid-svg")) {
      const wrap = document.createElement("div");
      wrap.innerHTML = `<svg id="hly-liquid-svg" aria-hidden="true" style="position:fixed;width:0;height:0;overflow:hidden;pointer-events:none;">
        <defs>
          ${buildKubeFilterMarkup("hly-kube-pill", "hly-kp", 220, 44, 20, { stdDev: 0, saturate: 1.8, dispersion: 0.14 })}
        </defs>
      </svg>`;
      document.body.insertBefore(wrap.firstElementChild, document.body.firstChild);
    }
  }

  function getTrackSlug(track) {
    if (track.classList.contains("bottom-nav")) return "bottom-nav";
    if (track.classList.contains("daily-seg")) return "daily-seg";
    if (track.classList.contains("tabs")) return "tabs";
    if (track.classList.contains("mode-segmented")) return "mode-segmented";
    if (track.classList.contains("timer-modes")) return "timer-modes";
    if (track.classList.contains("search-scope")) return "search-scope";
    if (track.classList.contains("search-scope")) return "search-scope";
    return "hpill";
  }

  function applyHorizontalKubeFilter(track, pill, w, h) {
    if (!isChromiumEngine() || !sideGlassActive() || root.dataset.glassLevel === "1" || !pill || w < 24 || h < 16) return;
    ensurePillFilterMarkup();
    const defs = document.querySelector("#hly-liquid-svg > defs");
    if (!defs) return;
    const slug = getTrackSlug(track);
    const filterId = `hly-khp-${slug}`;
    const prefix = `hly-khp-${slug}`;
    const rw = Math.round(w);
    const rh = Math.round(h);
    const key = `${rw}x${rh}x${root.dataset.glassLevel}`;

    if (hLastFilterKey.get(slug) === key && document.getElementById(filterId)) {
      pill.style.webkitBackdropFilter = `url(#${filterId})`;
      pill.style.backdropFilter = `url(#${filterId})`;
      pill.classList.add("has-liquid-svg");
      return;
    }

    const isBottomNav = slug === "bottom-nav";
    const bz = isBottomNav
      ? Math.min(9, Math.max(6, Math.round(h * 0.16)))
      : Math.min(11, Math.max(7, Math.round(h * 0.24)));
    const minDisp = isBottomNav ? 7 : Math.max(9, Math.round(h * 0.26));
    const maxDisp = isBottomNav ? 10 : Math.max(13, Math.round(h * 0.36));
    const maps = generateKubeGlassMaps(rw, rh, rh * 0.5, bz, {
      ior: isBottomNav ? 1.38 : 1.5,
      thicknessFactor: isBottomNav ? 0.95 : 1.2,
      minDisp,
      maxDisp,
    });

    let filter = document.getElementById(filterId);
    if (!filter) {
      const tmp = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      tmp.innerHTML = buildKubeFilterMarkup(filterId, prefix, maps.w, maps.h, maps.maxDisp, {
        stdDev: 0,
        saturate: isBottomNav ? 1.35 : 1.65,
        dispersion: isBottomNav ? 0.1 : 0.14,
      });
      filter = tmp.firstElementChild;
      if (filter) defs.appendChild(filter);
    } else {
      filter.setAttribute("width", String(maps.w));
      filter.setAttribute("height", String(maps.h));
    }

    const setImg = (id, uri) => {
      const img = document.getElementById(id);
      if (!img || !uri) return;
      img.setAttribute("width", String(maps.w));
      img.setAttribute("height", String(maps.h));
      img.setAttribute("href", uri);
      img.setAttributeNS("http://www.w3.org/1999/xlink", "href", uri);
    };
    setImg(`${prefix}-disp`, maps.dispUri);
    setImg(`${prefix}-spec`, maps.specUri);

    liquidFilterState[prefix] = {
      baseDisp: maps.maxDisp,
      dispersion: isBottomNav ? 0.1 : 0.14,
      lastScale: -1,
    };
    setLiquidFilterScale(prefix, 1.0);

    hLastFilterKey.set(slug, key);
    pill.style.webkitBackdropFilter = `url(#${filterId})`;
    pill.style.backdropFilter = `url(#${filterId})`;
    pill.classList.add("has-liquid-svg");
  }

  function applyPillKubeFilter(pill, w, h) {
    if (!sideGlassActive() || root.dataset.glassLevel === "1" || !pill || w < 24 || h < 16) return;
    ensurePillFilterMarkup();
    const filter = document.getElementById("hly-kube-pill");
    if (!filter) return;
    const key = `${Math.round(w)}x${Math.round(h)}`;
    if (key === lastPillKey && pill.classList.contains("has-liquid-svg")) return;
    lastPillKey = key;

    const maps = generateKubeGlassMaps(w, h, h * 0.5, 13, {
      ior: 1.5,
      thicknessFactor: 1.25,
      specWidth: 2.0,
      minDisp: 18,
      maxDisp: 24,
      dispersion: 0,
    });
    filter.setAttribute("width", String(maps.w));
    filter.setAttribute("height", String(maps.h));
    const setImg = (id, uri) => {
      const img = document.getElementById(id);
      if (!img || !uri) return;
      img.setAttribute("width", String(maps.w));
      img.setAttribute("height", String(maps.h));
      img.setAttribute("href", uri);
      img.setAttributeNS("http://www.w3.org/1999/xlink", "href", uri);
    };
    setImg("hly-kp-disp", maps.dispUri);
    setImg("hly-kp-spec", maps.specUri);
    const st = liquidFilterState["hly-kp"];
    if (st) {
      st.baseDisp = maps.maxDisp;
      st.dispersion = 0.14;
      st.lastScale = -1;
    }
    setLiquidFilterScale("hly-kp", 1.0);
    if (isChromiumEngine()) pill.classList.add("has-liquid-svg");
  }

  function syncTopbarRefraction() {
    const tb = document.querySelector(".topbar");
    if (!tb) return;
    const level = root.dataset.glassLevel || "2";
    if (!isChromiumEngine() || !sideGlassActive() || level === "1") {
      tb.classList.remove("has-liquid-svg");
      tb.style.backdropFilter = "";
      tb.style.webkitBackdropFilter = "";
      lastTopbarKey = "";
      return;
    }
    const r = tb.getBoundingClientRect();
    const rw = Math.round(r.width);
    const rh = Math.round(r.height);
    if (rw < 80 || rh < 24) return;
    const stdDev = 0;
    const key = `${rw}x${rh}x${level}`;
    if (key === lastTopbarKey && document.getElementById("hly-kube-topbar")) {
      tb.classList.add("has-liquid-svg");
      return;
    }
    ensurePillFilterMarkup();
    const defs = document.querySelector("#hly-liquid-svg > defs");
    if (!defs) return;
    const maps = generateKubeGlassMaps(rw, rh, Math.min(28, rh * 0.5), 11, {
      ior: 1.48,
      thicknessFactor: 1.15,
      minDisp: level === "2" ? 5 : level === "4" ? 15 : 11,
      maxDisp: level === "2" ? 8 : level === "4" ? 22 : 15,
      maxCanvasW: 512,
    });
    const oldFilter = document.getElementById("hly-kube-topbar");
    if (oldFilter) oldFilter.remove();
    const tmp = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    tmp.innerHTML = buildKubeFilterMarkup("hly-kube-topbar", "hly-ktb", maps.w, maps.h, maps.maxDisp, {
      stdDev,
      saturate: 1.65,
      dispersion: 0.14,
    });
    const filter = tmp.firstElementChild;
    if (filter) defs.appendChild(filter);
    const setImg = (id, uri) => {
      const img = document.getElementById(id);
      if (!img || !uri) return;
      img.setAttribute("width", String(maps.w));
      img.setAttribute("height", String(maps.h));
      img.setAttribute("href", uri);
      img.setAttributeNS("http://www.w3.org/1999/xlink", "href", uri);
    };
    setImg("hly-ktb-disp", maps.dispUri);
    setImg("hly-ktb-spec", maps.specUri);
    liquidFilterState["hly-ktb"] = { baseDisp: maps.maxDisp, dispersion: 0.14, lastScale: -1 };
    setLiquidFilterScale("hly-ktb", 1.0);
    lastTopbarKey = key;
    tb.classList.add("has-liquid-svg");
  }

  function setSidebarOverflow(active) {
    const sidebar = document.querySelector(".sidebar");
    if (!sidebar) return;
    if (active && sidebar.scrollHeight <= sidebar.clientHeight + 2) {
      sidebar.classList.add("is-pill-overflow");
    } else {
      sidebar.classList.remove("is-pill-overflow");
    }
  }

  function relBox(container, el) {
    const cr = container.getBoundingClientRect();
    const er = el.getBoundingClientRect();
    return {
      x: er.left - cr.left - container.clientLeft,
      y: er.top - cr.top - container.clientTop,
      w: er.width,
      h: er.height,
    };
  }

  function triggerNavTarget(el) {
    if (!el) return;
    syntheticClick = true;
    try {
      el.click();
    } finally {
      syntheticClick = false;
    }
  }

  // ---------------- 侧栏 L6385 原版 3 振子 sideSpring（点击临界阻尼零过冲，起拖单次 Q 弹浮起 1.162x） ----------------
  const sideSpring = {
    y: 0,
    v: 0,
    targetY: 0,
    stretch: 0,
    vStretch: 0,
    wallSquish: 0,
    swell: 1,
    vSwell: 0,
    retracting: false,
    dragging: false,
    initialized: false,
    raf: 0,
    lastT: 0,
  };
  let sideDragBound = false;
  let suppressClickUntil = 0;
  let syntheticClick = false;
  let navCommitRaf = 0;

  function getTopSideNavItems(nav) {
    if (!nav) return [];
    return Array.from(nav.querySelectorAll("[data-nav-key]")).filter((el) => {
      const r = el.getBoundingClientRect();
      return r.height > 0 && r.width > 0;
    });
  }

  function stepSideSpring(ts) {
    const nav = document.querySelector(".side-nav");
    const pill = nav?.querySelector(".side-liquid-pill");
    if (!nav || !pill || !sideGlassActive()) {
      sideSpring.raf = 0;
      return;
    }
    const dt = sideSpring.lastT
      ? Math.min(0.032, Math.max(0.001, (ts - sideSpring.lastT) / 1000))
      : 1 / 60;
    sideSpring.lastT = ts;

    // 振子 1：位置（拖拽快跟、碰边松手欠阻尼弹性收回、普通点击严格临界阻尼零过冲）
    const k = sideSpring.dragging ? 720 : sideSpring.retracting ? 420 : 340;
    const d = sideSpring.dragging ? 52 : sideSpring.retracting ? 28 : 37;
    const a = (sideSpring.targetY - sideSpring.y) * k - sideSpring.v * d;
    sideSpring.v += a * dt;
    sideSpring.y += sideSpring.v * dt;

    const speed = Math.abs(sideSpring.v);
    const dist = Math.abs(sideSpring.targetY - sideSpring.y);

    // 振子 2：临界阻尼微形变（点击丝滑无乱弹，仅触碰限位墙时轻柔压扁）
    const targetStretch = sideSpring.dragging
      ? sideSpring.wallSquish
      : Math.min(0.06, speed * 0.0001);
    const aStretch = (targetStretch - sideSpring.stretch) * 320 - sideSpring.vStretch * 34;
    sideSpring.vStretch += aStretch * dt;
    sideSpring.stretch += sideSpring.vStretch * dt;

    // 振子 3：浮起膨胀（仅开始拖动瞬间欠阻尼 Q 弹浮起一次，松手丝滑落位）
    const targetSwell = sideSpring.dragging ? 1.12 : 1.0;
    const kSwell = sideSpring.dragging ? 420 : 360;
    const dSwell = sideSpring.dragging ? 15 : 38;
    const aSwell = (targetSwell - sideSpring.swell) * kSwell - sideSpring.vSwell * dSwell;
    sideSpring.vSwell += aSwell * dt;
    sideSpring.swell += sideSpring.vSwell * dt;

    const clampedStretch = Math.max(-0.26, Math.min(0.36, sideSpring.stretch));
    const sy = sideSpring.swell * (1 + clampedStretch);
    const sx = sideSpring.swell / Math.pow(Math.max(0.7, 1 + clampedStretch), 0.65);

    const moving =
      sideSpring.dragging || speed > 24 || dist > 1.2 || Math.abs(clampedStretch) > 0.02;
    pill.classList.toggle("is-moving", moving);
    setSidebarOverflow(moving);

    const liftMul = 1 + Math.max(0, sideSpring.swell - 1) * 2.0 + (moving ? 0.1 : 0);
    setLiquidFilterScale("hly-kp", liftMul);

    const settled =
      !sideSpring.dragging &&
      dist < 0.25 &&
      speed < 0.8 &&
      Math.abs(sideSpring.stretch) < 0.004 &&
      Math.abs(sideSpring.vStretch) < 0.04 &&
      Math.abs(sideSpring.swell - 1) < 0.004 &&
      Math.abs(sideSpring.vSwell) < 0.04;

    if (settled) {
      sideSpring.y = sideSpring.targetY;
      sideSpring.v = 0;
      sideSpring.stretch = 0;
      sideSpring.vStretch = 0;
      sideSpring.swell = 1;
      sideSpring.vSwell = 0;
      sideSpring.wallSquish = 0;
      sideSpring.retracting = false;
      pill.style.transform = `translate3d(0, ${sideSpring.targetY.toFixed(2)}px, 0) scale(1, 1)`;
      setLiquidFilterScale("hly-kp", 1.0);
      pill.classList.remove("is-moving");
      setSidebarOverflow(false);
      sideSpring.raf = 0;
      sideSpring.lastT = 0;
      return;
    }

    pill.style.transform = `translate3d(0, ${sideSpring.y.toFixed(2)}px, 0) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
    sideSpring.raf = requestAnimationFrame(stepSideSpring);
  }

  function kickSideSpring() {
    if (!sideSpring.raf) {
      sideSpring.lastT = 0;
      sideSpring.raf = requestAnimationFrame(stepSideSpring);
    }
  }

  function snapSidePillTo(pill, y) {
    if (sideSpring.raf) {
      cancelAnimationFrame(sideSpring.raf);
      sideSpring.raf = 0;
    }
    sideSpring.y = y;
    sideSpring.targetY = y;
    sideSpring.v = 0;
    sideSpring.stretch = 0;
    sideSpring.vStretch = 0;
    sideSpring.swell = 1;
    sideSpring.vSwell = 0;
    sideSpring.wallSquish = 0;
    sideSpring.retracting = false;
    if (pill) {
      pill.style.transform = `translate3d(0, ${y.toFixed(2)}px, 0) scale(1, 1)`;
      pill.classList.remove("is-moving", "is-dragging");
    }
    setLiquidFilterScale("hly-kp", 1.0);
    setSidebarOverflow(false);
  }

  function bindSidePillDrag() {
    if (sideDragBound) return;
    sideDragBound = true;

    document.addEventListener(
      "dragstart",
      (e) => {
        if (e.target.closest?.(".side-nav, .has-h-pill")) e.preventDefault();
      },
      true,
    );

    document.addEventListener(
      "click",
      (e) => {
        if (!syntheticClick && Date.now() < suppressClickUntil) {
          e.preventDefault();
          e.stopPropagation();
        }
      },
      true,
    );

    let sStartY = 0;
    let sDragging = false;
    let sNav = null;
    let sPill = null;
    let sNavTop = 0;
    let sPillH = 44;
    let sBoxes = [];
    let sHoverBox = null;

    function clearDragHover() {
      for (const b of sBoxes) b.el.classList.remove("is-drag-hover");
    }

    document.addEventListener(
      "pointerdown",
      (e) => {
        if (!sideGlassActive() || (e.pointerType === "mouse" && e.button !== 0)) return;
        const nav = e.target.closest?.(".side-nav");
        const hitItem = e.target.closest?.("[data-nav-key]");
        if (!nav || !hitItem) return;
        cancelAnimationFrame(navCommitRaf);
        const items = getTopSideNavItems(nav);
        const pill = nav.querySelector(".side-liquid-pill");
        if (!items.length || !pill) return;
        const nr = nav.getBoundingClientRect();
        const topOrigin = nr.top + nav.clientTop;
        const boxes = items.map((el) => {
          const er = el.getBoundingClientRect();
          return { el, y: er.top - topOrigin, h: er.height };
        });
        const relY = e.clientY - topOrigin;
        const last = boxes[boxes.length - 1];
        if (relY < boxes[0].y || relY > last.y + last.h) return;
        sNav = nav;
        sPill = pill;
        sNavTop = topOrigin;
        sPillH = pill.offsetHeight || boxes[0].h || 44;
        sBoxes = boxes;
        sDragging = false;
        sHoverBox = null;
        sStartY = e.clientY;
      },
      { passive: true },
    );

    document.addEventListener(
      "pointermove",
      (e) => {
        if (!sNav || !sPill || !sBoxes.length) return;
        if (!sDragging && Math.abs(e.clientY - sStartY) < 4) return;
        if (!sDragging && !sideReduced()) {
          // 仅在开始拖动的一瞬间 Q 弹浮起一次（峰值 1.162x）
          sideSpring.vSwell = 2.2;
        }
        sDragging = true;
        sideSpring.dragging = true;
        sideSpring.initialized = true;
        sNav.classList.add("is-pill-dragging");
        sPill.classList.add("is-dragging");
        sPill.style.opacity = "1";
        setSidebarOverflow(true);

        const minY = sBoxes[0].y;
        const maxY = sBoxes[sBoxes.length - 1].y;
        const relCenter = e.clientY - sNavTop;
        const rawY = relCenter - sPillH * 0.5;
        const clampedY = Math.max(minY, Math.min(maxY, rawY));
        const rawOvershoot = rawY - clampedY;
        if (sideReduced()) {
          sideSpring.wallSquish = 0;
          sideSpring.targetY = clampedY;
          sideSpring.y = clampedY;
          sPill.style.transform = `translate3d(0, ${clampedY.toFixed(2)}px, 0) scale(1, 1)`;
        } else {
          const pull = rubberBand(rawOvershoot, 16);
          sideSpring.wallSquish = pull ? (Math.abs(pull) / 16) * 0.16 : 0;
          sideSpring.targetY = clampedY + pull;
          kickSideSpring();
        }

        let best = sBoxes[0];
        let bestDist = Math.abs(best.y + best.h * 0.5 - relCenter);
        for (let i = 1; i < sBoxes.length; i++) {
          const dist = Math.abs(sBoxes[i].y + sBoxes[i].h * 0.5 - relCenter);
          if (dist < bestDist) {
            best = sBoxes[i];
            bestDist = dist;
          }
        }
        if (sHoverBox !== best) {
          if (sHoverBox) sHoverBox.el.classList.remove("is-drag-hover");
          best.el.classList.add("is-drag-hover");
          sHoverBox = best;
        }
      },
      { passive: true },
    );

    const finishSide = () => {
      if (!sNav || !sPill) return;
      const wasDragging = sDragging;
      const hoverBox = sHoverBox;
      const navRef = sNav;
      const pillRef = sPill;
      const wasOverscrolled =
        sBoxes.length > 0 &&
        (sideSpring.y < sBoxes[0].y - 1 || sideSpring.y > sBoxes[sBoxes.length - 1].y + 1);
      clearDragHover();
      sNav.classList.remove("is-pill-dragging");
      sPill.classList.remove("is-dragging");
      sideSpring.dragging = false;
      sideSpring.wallSquish = 0;
      sideSpring.retracting = wasOverscrolled && !sideReduced();
      sNav = null;
      sPill = null;
      sBoxes = [];
      sHoverBox = null;
      sDragging = false;
      if (wasDragging) {
        suppressClickUntil = Date.now() + 280;
        if (hoverBox) {
          const target = hoverBox.el;
          const prevActive = navRef.querySelector("[aria-current=page]");
          const snapY = hoverBox.y;
          sideSpring.targetY = snapY;

          // 修复减少动态效果下拖在两项之间放手卡在中间的 bug：无论是否切换项均立即归位
          if (sideReduced()) {
            snapSidePillTo(pillRef, snapY);
          }

          if (target !== prevActive) {
            if (prevActive) {
              prevActive.classList.remove("active");
              prevActive.removeAttribute("aria-current");
            }
            target.classList.add("active");
            target.setAttribute("aria-current", "page");
            if (!sideReduced()) {
              kickSideSpring();
            }
            cancelAnimationFrame(navCommitRaf);
            navCommitRaf = requestAnimationFrame(() => {
              if (target.isConnected) triggerNavTarget(target);
            });
          } else if (!sideReduced()) {
            kickSideSpring();
          }
        } else {
          syncSidePill(!sideReduced());
        }
      }
    };
    document.addEventListener("pointerup", finishSide);
    document.addEventListener("pointercancel", finishSide);
    window.addEventListener("blur", finishSide);
  }

  function syncSidePill(animate = true) {
    bindSidePillDrag();
    const nav = document.querySelector(".side-nav");
    if (nav) {
      let pill = nav.querySelector(".side-liquid-pill");
      if (!pill) {
        pill = document.createElement("span");
        pill.className = "side-liquid-pill";
        pill.setAttribute("aria-hidden", "true");
        nav.prepend(pill);
      }
      const items = getTopSideNavItems(nav);
      const active = items.find((el) => el.classList.contains("active"));
      if (!sideGlassActive() || !active) {
        pill.style.opacity = "0";
        pill.classList.remove("is-moving", "is-dragging");
        setSidebarOverflow(false);
        if (sideSpring.raf) {
          cancelAnimationFrame(sideSpring.raf);
          sideSpring.raf = 0;
        }
        sideSpring.initialized = false;
        sideSpring.v = 0;
        sideSpring.stretch = 0;
        sideSpring.vStretch = 0;
        sideSpring.swell = 1;
        sideSpring.vSwell = 0;
      } else {
        const box = relBox(nav, active);
        pill.style.left = `${box.x.toFixed(2)}px`;
        pill.style.top = "0px";
        pill.style.width = `${box.w.toFixed(2)}px`;
        pill.style.height = `${box.h.toFixed(2)}px`;
        pill.style.opacity = "1";
        applyPillKubeFilter(pill, box.w, box.h);
        sideSpring.targetY = box.y;

        if (!sideSpring.initialized || !animate || sideReduced()) {
          sideSpring.initialized = true;
          snapSidePillTo(pill, box.y);
        } else if (
          !sideSpring.raf &&
          !sideSpring.dragging &&
          Math.abs(sideSpring.y - box.y) < 0.25
        ) {
          // 已精准落位时不重复 kick
        } else {
          kickSideSpring();
        }
      }
    }
    syncAllHorizontalPills(animate);
    syncTopbarRefraction();
  }

  // ---------------- 全站横向分段/标签/底栏统一液态玻璃引擎 ----------------
  const H_TRACK_SEL = ".bottom-nav, .daily-seg, .tabs, .mode-segmented, .timer-modes, .search-scope";
  const hStates = new WeakMap();
  const lastTrackBox = new Map();
  let hDragBound = false;

  function isFocusTrack(track) {
    return (
      track.classList.contains("timer-modes") &&
      Boolean(track.closest(".timer-panel.timer-focus"))
    );
  }

  function getTrackKey(track) {
    if (track.classList.contains("bottom-nav")) return "bottom-nav";
    if (track.classList.contains("daily-seg"))
      return "daily-seg:" + (track.getAttribute("aria-label") || "default");
    if (track.classList.contains("tabs")) {
      const route = document.querySelector(".sheet-inner")?.dataset.route || "";
      return "tabs:" + (route.split("/")[0] || "default");
    }
    if (track.classList.contains("mode-segmented")) return "mode-segmented";
    if (track.classList.contains("timer-modes")) return "timer-modes";
    if (track.classList.contains("search-scope")) return "search-scope";
    if (track.classList.contains("search-scope")) return "search-scope";
    return "";
  }

  function getTrackItems(track) {
    const sel = track.classList.contains("bottom-nav")
      ? ".bnav-btn[data-bnav-key]"
      : ":scope > button";
    return Array.from(track.querySelectorAll(sel)).filter((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });
  }

  function getActiveTrackItem(track, items) {
    if (track.classList.contains("timer-modes") || track.classList.contains("search-scope")) {
      return items.find((el) => el.getAttribute("aria-pressed") === "true") || null;
    }
    return items.find((el) => el.classList.contains("active")) || null;
  }

  function getHState(track) {
    let st = hStates.get(track);
    if (!st) {
      st = {
        x: 0,
        vx: 0,
        targetX: 0,
        y: 0,
        w: 60,
        vw: 0,
        targetW: 60,
        h: 36,
        stretch: 0,
        vStretch: 0,
        wallSquish: 0,
        swell: 1,
        vSwell: 0,
        retracting: false,
        dragging: false,
        initialized: false,
        raf: 0,
        lastT: 0,
        lastStyleW: -1,
        lastStyleH: -1,
      };
      hStates.set(track, st);
    }
    return st;
  }

  function setHPillSize(pill, st, w, h) {
    const rw = Math.round(Math.max(24, w) * 100) / 100;
    const rh = Math.round(Math.max(24, h) * 100) / 100;
    if (rw !== st.lastStyleW) {
      st.lastStyleW = rw;
      pill.style.width = `${rw.toFixed(2)}px`;
    }
    if (rh !== st.lastStyleH) {
      st.lastStyleH = rh;
      pill.style.height = `${rh.toFixed(2)}px`;
    }
  }

  function snapHPill(track, pill, st, box) {
    if (st.raf) {
      cancelAnimationFrame(st.raf);
      st.raf = 0;
    }
    st.x = box.x;
    st.targetX = box.x;
    st.vx = 0;
    st.y = box.y;
    st.w = box.w;
    st.targetW = box.w;
    st.vw = 0;
    st.h = box.h;
    st.stretch = 0;
    st.vStretch = 0;
    st.swell = 1;
    st.vSwell = 0;
    st.wallSquish = 0;
    st.retracting = false;
    if (pill) {
      setHPillSize(pill, st, box.w, box.h);
      pill.style.transform = `translate3d(${box.x.toFixed(2)}px, ${box.y.toFixed(2)}px, 0) scale(1, 1)`;
      pill.classList.remove("is-moving", "is-dragging");
      applyHorizontalKubeFilter(track, pill, box.w, box.h);
    }
    setLiquidFilterScale(`hly-khp-${getTrackSlug(track)}`, 1.0);
  }

  function stepHSpring(track, st, ts) {
    const pill = track.querySelector(":scope > .h-liquid-pill");
    if (!track.isConnected || !pill || !sideGlassActive() || isFocusTrack(track)) {
      st.raf = 0;
      return;
    }
    const dt = st.lastT ? Math.min(0.032, Math.max(0.001, (ts - st.lastT) / 1000)) : 1 / 60;
    st.lastT = ts;

    // 振子 1：位置 X（拖拽快跟、碰边松手弹性收回、点击严格临界阻尼）与宽度 W
    const kX = st.dragging ? 720 : st.retracting ? 420 : 340;
    const dX = st.dragging ? 52 : st.retracting ? 28 : 37;
    st.vx += ((st.targetX - st.x) * kX - st.vx * dX) * dt;
    st.x += st.vx * dt;
    const kW = st.dragging ? 720 : 340;
    const dW = st.dragging ? 52 : 37;
    st.vw += ((st.targetW - st.w) * kW - st.vw * dW) * dt;
    st.w += st.vw * dt;

    const speed = Math.abs(st.vx);
    const dist = Math.abs(st.targetX - st.x);
    const distW = Math.abs(st.targetW - st.w);

    // 振子 2：临界阻尼微形变（水平方向）
    const targetStretch = st.dragging ? st.wallSquish : Math.min(0.06, speed * 0.0001);
    st.vStretch += ((targetStretch - st.stretch) * 320 - st.vStretch * 34) * dt;
    st.stretch += st.vStretch * dt;

    // 振子 3：浮起膨胀（起拖瞬间单次 Q 弹浮起 ~1.16x，松手丝滑落位）
    const targetSwell = st.dragging ? 1.12 : 1.0;
    const kSwell = st.dragging ? 420 : 360;
    const dSwell = st.dragging ? 15 : 38;
    st.vSwell += ((targetSwell - st.swell) * kSwell - st.vSwell * dSwell) * dt;
    st.swell += st.vSwell * dt;

    const clampedStretch = Math.max(-0.26, Math.min(0.36, st.stretch));
    const sx = st.swell * (1 + clampedStretch);
    const sy = st.swell / Math.pow(Math.max(0.7, 1 + clampedStretch), 0.65);

    const moving = st.dragging || speed > 24 || dist > 1.2 || distW > 1.2 || Math.abs(clampedStretch) > 0.02;
    pill.classList.toggle("is-moving", moving);

    const liftMul = 1 + Math.max(0, st.swell - 1) * 2.0 + (moving ? 0.1 : 0);
    setLiquidFilterScale(`hly-khp-${getTrackSlug(track)}`, liftMul);

    const key = getTrackKey(track);
    if (key) {
      lastTrackBox.set(key, { x: st.x, y: st.y, w: st.w, h: st.h, vx: st.vx, vw: st.vw, ts: Date.now() });
    }

    const settled =
      !st.dragging &&
      dist < 0.25 &&
      distW < 0.25 &&
      speed < 0.8 &&
      Math.abs(st.vw) < 0.8 &&
      Math.abs(st.stretch) < 0.004 &&
      Math.abs(st.vStretch) < 0.04 &&
      Math.abs(st.swell - 1) < 0.004 &&
      Math.abs(st.vSwell) < 0.04;

    if (settled) {
      snapHPill(track, pill, st, { x: st.targetX, y: st.y, w: st.targetW, h: st.h });
      st.lastT = 0;
      return;
    }

    setHPillSize(pill, st, st.w, st.h);
    pill.style.transform = `translate3d(${st.x.toFixed(2)}px, ${st.y.toFixed(2)}px, 0) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
    st.raf = requestAnimationFrame((t) => stepHSpring(track, st, t));
  }

  function kickHSpring(track, st) {
    if (!st.raf) {
      st.lastT = 0;
      st.raf = requestAnimationFrame((t) => stepHSpring(track, st, t));
    }
  }

  function syncHorizontalPill(track, animate = true) {
    if (!track) return;
    let pill = track.querySelector(":scope > .h-liquid-pill");
    if (!sideGlassActive() || isFocusTrack(track)) {
      track.classList.remove("has-h-pill", "is-pill-dragging");
      if (pill) {
        pill.style.opacity = "0";
        pill.style.backdropFilter = "";
        pill.style.webkitBackdropFilter = "";
        pill.classList.remove("is-moving", "is-dragging", "has-liquid-svg");
      }
      const oldSt = hStates.get(track);
      if (oldSt?.raf) {
        cancelAnimationFrame(oldSt.raf);
        oldSt.raf = 0;
      }
      return;
    }
    const items = getTrackItems(track);
    const active = getActiveTrackItem(track, items);
    if (!items.length || !active) {
      if (pill) pill.style.opacity = "0";
      return;
    }
    ensurePillFilterMarkup();
    if (!pill) {
      pill = document.createElement("span");
      pill.className = "h-liquid-pill";
      pill.setAttribute("aria-hidden", "true");
      track.prepend(pill);
    }
    track.classList.add("has-h-pill");

    const box = relBox(track, active);
    pill.style.left = "0px";
    pill.style.top = "0px";
    pill.style.opacity = "1";
    applyHorizontalKubeFilter(track, pill, box.w, box.h);

    const st = getHState(track);
    const key = getTrackKey(track);
    const prevSaved = key ? lastTrackBox.get(key) : null;
    const canContinue =
      animate &&
      !sideReduced() &&
      !st.initialized &&
      prevSaved &&
      Date.now() - prevSaved.ts < 2000 &&
      Math.abs(prevSaved.y - box.y) < 12;

    if (canContinue) {
      st.x = prevSaved.x;
      st.y = box.y;
      st.w = prevSaved.w;
      st.h = box.h;
      st.vx = prevSaved.vx || 0;
      st.vw = prevSaved.vw || 0;
      st.targetX = box.x;
      st.targetW = box.w;
      st.initialized = true;
      setHPillSize(pill, st, st.w, st.h);
      pill.style.transform = `translate3d(${st.x.toFixed(2)}px, ${st.y.toFixed(2)}px, 0) scale(1, 1)`;
      if (key) {
        lastTrackBox.set(key, { x: st.x, y: st.y, w: st.w, h: st.h, vx: st.vx, vw: st.vw, ts: Date.now() });
      }
      kickHSpring(track, st);
    } else if (!st.initialized || !animate || sideReduced()) {
      st.initialized = true;
      snapHPill(track, pill, st, box);
      if (key) {
        lastTrackBox.set(key, { x: box.x, y: box.y, w: box.w, h: box.h, vx: 0, vw: 0, ts: Date.now() });
      }
    } else if (
      !st.raf &&
      !st.dragging &&
      Math.abs(st.x - box.x) < 0.25 &&
      Math.abs(st.w - box.w) < 0.25 &&
      Math.abs(st.y - box.y) < 0.25
    ) {
      if (key) {
        lastTrackBox.set(key, { x: box.x, y: box.y, w: box.w, h: box.h, vx: 0, vw: 0, ts: Date.now() });
      }
    } else {
      st.y = box.y;
      st.h = box.h;
      st.targetX = box.x;
      st.targetW = box.w;
      kickHSpring(track, st);
      if (key) {
        lastTrackBox.set(key, { x: st.x, y: st.y, w: st.w, h: st.h, vx: st.vx, vw: st.vw, ts: Date.now() });
      }
    }
  }

  function syncAllHorizontalPills(animate = true) {
    bindHorizontalPillDrag();
    document.querySelectorAll(H_TRACK_SEL).forEach((track) => syncHorizontalPill(track, animate));
  }

  function bindHorizontalPillDrag() {
    if (hDragBound) return;
    hDragBound = true;

    let hStartX = 0;
    let hDragging = false;
    let hTrack = null;
    let hPill = null;
    let hSt = null;
    let hBoxes = [];
    let hHover = null;
    let hLeftOrigin = 0;

    function clearHHover() {
      for (const b of hBoxes) b.el.classList.remove("is-drag-hover");
    }

    document.addEventListener(
      "pointerdown",
      (e) => {
        if (!sideGlassActive() || (e.pointerType === "mouse" && e.button !== 0)) return;
        const track = e.target.closest?.(H_TRACK_SEL);
        if (!track || isFocusTrack(track) || !track.classList.contains("has-h-pill")) return;
        const pill = track.querySelector(":scope > .h-liquid-pill");
        const items = getTrackItems(track);
        if (!pill || items.length < 2) return;
        const tr = track.getBoundingClientRect();
        const leftOrigin = tr.left + track.clientLeft;
        const topOrigin = tr.top + track.clientTop;
        const boxes = items.map((el) => {
          const er = el.getBoundingClientRect();
          return { el, x: er.left - leftOrigin, y: er.top - topOrigin, w: er.width, h: er.height };
        });
        hTrack = track;
        hPill = pill;
        hSt = getHState(track);
        hBoxes = boxes;
        hLeftOrigin = leftOrigin;
        hDragging = false;
        hHover = null;
        hStartX = e.clientX;
      },
      { passive: true },
    );

    document.addEventListener(
      "pointermove",
      (e) => {
        if (!hTrack || !hPill || !hSt || !hBoxes.length) return;
        if (!hDragging && Math.abs(e.clientX - hStartX) < 4) return;
        if (!hDragging && !sideReduced()) {
          hSt.vSwell = 2.2;
        }
        hDragging = true;
        hSt.dragging = true;
        hSt.initialized = true;
        hTrack.classList.add("is-pill-dragging");
        hPill.classList.add("is-dragging");
        hPill.style.opacity = "1";

        const relCenter = e.clientX - hLeftOrigin;
        let best = hBoxes[0];
        let bestDist = Math.abs(best.x + best.w * 0.5 - relCenter);
        for (let i = 1; i < hBoxes.length; i++) {
          const dist = Math.abs(hBoxes[i].x + hBoxes[i].w * 0.5 - relCenter);
          if (dist < bestDist) {
            best = hBoxes[i];
            bestDist = dist;
          }
        }
        if (hHover !== best) {
          if (hHover) hHover.el.classList.remove("is-drag-hover");
          best.el.classList.add("is-drag-hover");
          hHover = best;
        }

        const minX = Math.min(...hBoxes.map((b) => b.x));
        const maxRight = Math.max(...hBoxes.map((b) => b.x + b.w));
        const maxX = Math.max(minX, maxRight - best.w);
        const rawX = relCenter - best.w * 0.5;
        const clampedX = Math.max(minX, Math.min(maxX, rawX));
        const rawOvershoot = rawX - clampedX;
        hSt.y = best.y;
        hSt.h = best.h;
        hSt.targetW = best.w;

        if (sideReduced()) {
          hSt.wallSquish = 0;
          hSt.targetX = clampedX;
          hSt.x = clampedX;
          hSt.w = best.w;
          setHPillSize(hPill, hSt, best.w, best.h);
          hPill.style.transform = `translate3d(${clampedX.toFixed(2)}px, ${best.y.toFixed(2)}px, 0) scale(1, 1)`;
        } else {
          const pull = rubberBand(rawOvershoot, 16);
          hSt.wallSquish = pull ? (Math.abs(pull) / 16) * 0.16 : 0;
          hSt.targetX = clampedX + pull;
          kickHSpring(hTrack, hSt);
        }
      },
      { passive: true },
    );

    const finishH = () => {
      if (!hTrack || !hPill || !hSt) return;
      const wasDragging = hDragging;
      const hoverBox = hHover;
      const trackRef = hTrack;
      const pillRef = hPill;
      const stRef = hSt;
      const minBoxX = hBoxes.length ? Math.min(...hBoxes.map((b) => b.x)) : 0;
      const maxBoxRight = hBoxes.length ? Math.max(...hBoxes.map((b) => b.x + b.w)) : 0;
      const wasOverscrolled =
        hBoxes.length > 0 &&
        (stRef.x < minBoxX - 1 || (hoverBox && stRef.x > maxBoxRight - hoverBox.w + 1));
      clearHHover();
      trackRef.classList.remove("is-pill-dragging");
      pillRef.classList.remove("is-dragging");
      stRef.dragging = false;
      stRef.wallSquish = 0;
      stRef.retracting = wasOverscrolled && !sideReduced();
      hTrack = null;
      hPill = null;
      hSt = null;
      hBoxes = [];
      hHover = null;
      hDragging = false;
      if (wasDragging) {
        suppressClickUntil = Date.now() + 280;
        if (hoverBox) {
          const target = hoverBox.el;
          const prevActive = getActiveTrackItem(trackRef, getTrackItems(trackRef));
          const key = getTrackKey(trackRef);
          if (key) {
            lastTrackBox.set(key, { x: stRef.x, y: hoverBox.y, w: stRef.w, h: hoverBox.h, vx: stRef.vx, vw: stRef.vw, ts: Date.now() });
          }

          // 减少动态效果下无论是否切换项均立即归位到最近项，绝不卡在中间
          if (sideReduced()) {
            snapHPill(trackRef, pillRef, stRef, hoverBox);
          } else {
            stRef.y = hoverBox.y;
            stRef.h = hoverBox.h;
            stRef.targetX = hoverBox.x;
            stRef.targetW = hoverBox.w;
            kickHSpring(trackRef, stRef);
          }

          if (target !== prevActive) {
            requestAnimationFrame(() => {
              if (target.isConnected) triggerNavTarget(target);
            });
          }
        } else {
          syncHorizontalPill(trackRef, !sideReduced());
        }
      }
    };
    document.addEventListener("pointerup", finishH);
    document.addEventListener("pointercancel", finishH);
    window.addEventListener("blur", finishH);

    document.addEventListener(
      "click",
      (e) => {
        const track = e.target.closest?.(H_TRACK_SEL);
        if (track) {
          requestAnimationFrame(() => {
            if (track.isConnected) syncHorizontalPill(track, true);
          });
        }
      },
      { passive: true },
    );
  }

  let resizeTimer = 0;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      lastPillKey = "";
      lastTopbarKey = "";
      hLastFilterKey.clear();
      syncSidePill(false);
    }, 80);
  });

  new MutationObserver(() => syncSidePill(false)).observe(root, {
    attributeFilter: ["data-glass", "data-transparency", "data-motion", "data-glass-level"],
  });

  // ---------------- 页面内容无抖动切换 ----------------
  function page(inner, html, route) {
    const changed = route !== inner.dataset.route;
    inner.dataset.route = route;
    inner.innerHTML = html;
    syncAllHorizontalPills(changed);
  }

  let timer;
  function theme() {
    if (reduced()) return;
    root.classList.add("changing-theme");
    clearTimeout(timer);
    timer = setTimeout(() => root.classList.remove("changing-theme"), 320);
  }

  return { moveCapsule, syncSidePill, syncHorizontalPills: syncAllHorizontalPills, page, theme, reduced };
})();
