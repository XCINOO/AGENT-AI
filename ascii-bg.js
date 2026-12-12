/*!
 * Unknown AI — OpenClaw-Inspired Animated ASCII Background (Performance-Optimized)
 * Pure HTML5 Canvas + Vanilla JS, zero dependencies.
 */
(function (root, doc) {
  "use strict";

  var PROFILES = {
    high: {
      fps: 30,
      densityScale: 1.0,
      glowScale: 1.0,
      resolutionScale: 1.0,
      maxDpr: 2.0,
      pointerGlow: true,
      useRing: true,
      useScan: true,
      staticOnly: false
    },
    medium: {
      fps: 20,
      densityScale: 0.8,
      glowScale: 0.6,
      resolutionScale: 0.9,
      maxDpr: 1.5,
      pointerGlow: false,
      useRing: false,
      useScan: true,
      staticOnly: false
    },
    low: {
      fps: 14,
      densityScale: 0.55,
      glowScale: 0,
      resolutionScale: 0.75,
      maxDpr: 1.0,
      pointerGlow: false,
      useRing: false,
      useScan: false,
      staticOnly: false
    }
  };

  var DEFAULT_CONFIG = {
    // 'auto' | 'high' | 'medium' | 'low'
    profile: "auto",
    // Animation speed multiplier (0.2 = ultra slow, 1.0 = default, 2.0 = brisk)
    speed: 1.0,
    // Character grid density multiplier (0.5..1.8)
    density: 1.0,
    // Soft white & purple glow intensity (0 = crisp only, 1.0 = balanced, 1.6 = stronger)
    glowIntensity: 1.0,
    // Optional explicit overrides (null = use active profile defaults)
    targetFps: null,
    resolutionScale: null,
    maxDpr: null,
    pointerGlow: null,
    // Automatic runtime downgrade if average render frame exceeds budget
    adaptiveGovernor: true,
    // Ordered ASCII luminance ramp (low density -> high density)
    chars: " .:-~=+*/|x#%@",
    colors: {
      dark: {
        background: "#050505",
        base: "#8b84a3",
        purple: "#a855f7",
        purpleBright: "#c084fc",
        white: "#f5f3ff",
        purpleGlow: "rgba(168, 85, 247, 0.72)",
        whiteGlow: "rgba(245, 243, 255, 0.78)"
      },
      light: {
        background: "#f6f4f9",
        base: "#7d7596",
        purple: "#7c3aed",
        purpleBright: "#9333ea",
        white: "#3b2f5e",
        purpleGlow: "rgba(124, 58, 237, 0.35)",
        whiteGlow: "rgba(91, 33, 182, 0.28)"
      }
    }
  };

  // Precomputed 2048-entry sine LUT (eliminates per-cell Math.sin / Math.cos calls)
  var LUT_SIZE = 2048;
  var LUT_MASK = LUT_SIZE - 1;
  var TWO_PI = Math.PI * 2;
  var HALF_PI = Math.PI * 0.5;
  var RAD_TO_LUT = LUT_SIZE / TWO_PI;
  var SIN_LUT = new Float32Array(LUT_SIZE);
  for (var li = 0; li < LUT_SIZE; li++) {
    SIN_LUT[li] = Math.sin((li / LUT_SIZE) * TWO_PI);
  }

  function fastSin(rad) {
    return SIN_LUT[((rad * RAD_TO_LUT) | 0) & LUT_MASK];
  }

  function fastCos(rad) {
    return SIN_LUT[(((rad + HALF_PI) * RAD_TO_LUT) | 0) & LUT_MASK];
  }

  function clamp(val, min, max) {
    return val < min ? min : val > max ? max : val;
  }

  function extend(target, source) {
    var out = {};
    var k;
    if (target) {
      for (k in target) {
        if (Object.prototype.hasOwnProperty.call(target, k)) out[k] = target[k];
      }
    }
    if (source) {
      for (k in source) {
        if (Object.prototype.hasOwnProperty.call(source, k)) out[k] = source[k];
      }
    }
    return out;
  }

  function toggleClass(el, cls, on) {
    if (!el || !el.classList) return;
    if (on) el.classList.add(cls);
    else el.classList.remove(cls);
  }

  function nowMs() {
    return root.performance && typeof root.performance.now === "function"
      ? root.performance.now()
      : Date.now();
  }

  function mergeConfig(base, custom) {
    custom = custom || {};
    return {
      profile: custom.profile === "high" || custom.profile === "medium" || custom.profile === "low" || custom.profile === "auto"
        ? custom.profile
        : base.profile,
      speed: typeof custom.speed === "number" ? custom.speed : base.speed,
      density: typeof custom.density === "number" ? custom.density : base.density,
      glowIntensity: typeof custom.glowIntensity === "number" ? custom.glowIntensity : base.glowIntensity,
      targetFps: custom.targetFps === null || typeof custom.targetFps === "number" ? custom.targetFps : base.targetFps,
      resolutionScale: custom.resolutionScale === null || typeof custom.resolutionScale === "number" ? custom.resolutionScale : base.resolutionScale,
      maxDpr: custom.maxDpr === null || typeof custom.maxDpr === "number" ? custom.maxDpr : base.maxDpr,
      pointerGlow: custom.pointerGlow === null || typeof custom.pointerGlow === "boolean" ? custom.pointerGlow : base.pointerGlow,
      adaptiveGovernor: typeof custom.adaptiveGovernor === "boolean" ? custom.adaptiveGovernor : base.adaptiveGovernor,
      chars: typeof custom.chars === "string" && custom.chars.length >= 4 ? custom.chars : base.chars,
      colors: {
        dark: extend(base.colors.dark, custom.colors && custom.colors.dark),
        light: extend(base.colors.light, custom.colors && custom.colors.light)
      }
    };
  }

  function detectDeviceCapabilities(hasFinePointer, viewportWidth) {
    var nav = root.navigator || {};
    var conn = nav.connection || nav.mozConnection || nav.webkitConnection || null;
    var saveData = !!(conn && conn.saveData);
    var effectiveType = conn && typeof conn.effectiveType === "string" ? conn.effectiveType : "";
    var cores = typeof nav.hardwareConcurrency === "number" ? nav.hardwareConcurrency : 0;
    var memory = typeof nav.deviceMemory === "number" ? nav.deviceMemory : 0;
    var isSmallScreen = viewportWidth > 0 && viewportWidth < 768;
    var isTabletOrTouch = !hasFinePointer || (viewportWidth > 0 && viewportWidth <= 1024);

    if (saveData || effectiveType === "2g" || effectiveType === "slow-2g") {
      return { profile: "low", saveData: saveData };
    }
    if ((memory > 0 && memory <= 2) || (cores > 0 && cores <= 2)) {
      return { profile: "low", saveData: false };
    }
    if ((memory > 0 && memory <= 4) || (cores > 0 && cores <= 4) || isSmallScreen || isTabletOrTouch) {
      // Flagship desktops/tablets with >=8 cores & >=6GB RAM can still run medium/high smoothly;
      // mobile & touch devices stay conservative at medium to preserve battery.
      if (!isSmallScreen && hasFinePointer && cores >= 6 && (memory === 0 || memory >= 6)) {
        return { profile: "high", saveData: false };
      }
      return { profile: "medium", saveData: false };
    }
    return { profile: "high", saveData: false };
  }

  function createAsciiBackground(userConfig) {
    var container = doc.getElementById("asciiBg");
    var canvas = doc.getElementById("asciiBgCanvas");
    if (!container || !canvas) return null;

    var ctx = null;
    try {
      ctx = typeof canvas.getContext === "function" ? canvas.getContext("2d", { alpha: true }) : null;
    } catch (err) {
      ctx = null;
    }

    if (!ctx) {
      container.classList.add("ascii-bg--fallback");
      return {
        configure: function () {},
        setProfile: function () {},
        pause: function () {},
        resume: function () {},
        redraw: function () {},
        destroy: function () {},
        getConfig: function () { return mergeConfig(DEFAULT_CONFIG, userConfig || {}); },
        getStats: function () { return { profile: "fallback", fallback: true }; }
      };
    }

    var config = mergeConfig(DEFAULT_CONFIG, userConfig || {});
    var motionMq = root.matchMedia ? root.matchMedia("(prefers-reduced-motion: reduce)") : null;
    var finePointerMq = root.matchMedia ? root.matchMedia("(hover: hover) and (pointer: fine)") : null;

    var atlasCanvas = doc.createElement("canvas");
    var atlasCtx = atlasCanvas.getContext ? atlasCanvas.getContext("2d") : null;
    if (!atlasCtx) {
      container.classList.add("ascii-bg--fallback");
      return {
        configure: function () {},
        setProfile: function () {},
        pause: function () {},
        resume: function () {},
        redraw: function () {},
        destroy: function () {},
        getConfig: function () { return mergeConfig(DEFAULT_CONFIG, userConfig || {}); },
        getStats: function () { return { profile: "fallback", fallback: true }; }
      };
    }

    var loaderEl = doc.getElementById("loader");
    var initialW = container.clientWidth || root.innerWidth || 1024;
    var initialFine = !!(finePointerMq && finePointerMq.matches);
    var cap = detectDeviceCapabilities(initialFine, initialW);

    var state = {
      destroyed: false,
      paused: false,
      inViewport: true,
      loaderBlocking: !!(loaderEl && loaderEl.classList && !loaderEl.classList.contains("hidden")),
      reducedMotion: !!(motionMq && motionMq.matches),
      hasFinePointer: initialFine,
      saveData: cap.saveData,
      lowBattery: false,
      detectedProfile: cap.profile,
      activeProfile: config.profile === "auto" ? cap.profile : config.profile,
      theme: doc.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark",
      width: 0,
      height: 0,
      widthPx: 0,
      heightPx: 0,
      dpr: 1,
      resolutionScale: 1,
      effectiveScale: 1,
      isMobile: false,
      cols: 0,
      rows: 0,
      cellW: 12,
      cellH: 16,
      fontSize: 11,
      pad: 0,
      padPx: 0,
      slotW: 12,
      slotH: 16,
      slotWPx: 12,
      slotHPx: 16,
      tierCount: 4,
      // Pre-allocated typed buffers (zero per-frame heap allocations)
      cellNoise: new Float32Array(0),
      colNx: new Float32Array(0),
      colAx: new Float32Array(0),
      colDxSq: new Float32Array(0),
      colDxPx: new Int32Array(0),
      rowNy: new Float32Array(0),
      rowDySq: new Float32Array(0),
      rowDyPx: new Int32Array(0),
      // Loop & adaptive frame budget tracking
      rafId: 0,
      resizeTimer: 0,
      lastFrameTime: 0,
      lastDrawTime: 0,
      simTime: 4.2,
      avgRenderMs: 0,
      slowStreak: 0,
      // Pointer state (desktop high-tier only)
      pointerX: -9999,
      pointerY: -9999,
      pointerTargetX: -9999,
      pointerTargetY: -9999,
      pointerStrength: 0,
      pointerTargetStrength: 0
    };

    function getActiveProfileSettings() {
      var p = PROFILES[state.activeProfile] || PROFILES.medium;
      var fps = config.targetFps !== null ? clamp(config.targetFps, 1, 60) : p.fps;
      var resScale = config.resolutionScale !== null ? clamp(config.resolutionScale, 0.4, 1.0) : p.resolutionScale;
      var maxDpr = config.maxDpr !== null ? clamp(config.maxDpr, 1, 3) : p.maxDpr;
      var pointerGlow = config.pointerGlow !== null ? config.pointerGlow : p.pointerGlow;
      var glow = clamp(config.glowIntensity * p.glowScale, 0, 2);
      return {
        name: state.activeProfile,
        fps: fps,
        densityScale: p.densityScale,
        glow: glow,
        resolutionScale: resScale,
        maxDpr: maxDpr,
        pointerGlow: pointerGlow,
        useRing: p.useRing,
        useScan: p.useScan,
        staticOnly: p.staticOnly || (state.saveData && state.activeProfile === "low")
      };
    }

    function applyProfileClasses() {
      toggleClass(container, "ascii-bg--low", state.activeProfile === "low");
      toggleClass(container, "ascii-bg--medium", state.activeProfile === "medium");
    }

    function hash2D(col, row) {
      var n = (col * 374761393 + row * 668265263) ^ 0x5bf03635;
      n = (n ^ (n >>> 13)) * 1274126177;
      return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
    }

    function buildAtlas() {
      if (state.destroyed) return;

      var prof = getActiveProfileSettings();
      var palette = config.colors[state.theme] || config.colors.dark;
      var glow = prof.glow;
      var scale = state.effectiveScale;

      state.pad = glow > 0.05 ? Math.ceil(10 * glow) : 0;
      state.slotW = state.cellW + state.pad * 2;
      state.slotH = state.cellH + state.pad * 2;
      state.padPx = Math.round(state.pad * scale);
      state.slotWPx = Math.max(1, Math.round(state.slotW * scale));
      state.slotHPx = Math.max(1, Math.round(state.slotH * scale));

      // Low profile uses only 2 crisp tiers (no shadowBlur) to keep atlas tiny and fast
      var tiers = glow <= 0.05
        ? [
            { fill: palette.base, shadow: "transparent", blur: 0 },
            { fill: palette.purpleBright, shadow: "transparent", blur: 0 }
          ]
        : [
            { fill: palette.base, shadow: "transparent", blur: 0 },
            { fill: palette.purple, shadow: palette.purpleGlow, blur: 5.0 * glow },
            { fill: palette.purpleBright, shadow: palette.purpleGlow, blur: 8.5 * glow },
            { fill: palette.white, shadow: palette.whiteGlow, blur: 9.5 * glow }
          ];

      state.tierCount = tiers.length;
      var chars = config.chars;
      atlasCanvas.width = chars.length * state.slotWPx;
      atlasCanvas.height = tiers.length * state.slotHPx;
      atlasCtx.clearRect(0, 0, atlasCanvas.width, atlasCanvas.height);

      var fontSpec =
        state.fontSize +
        "px 'JetBrains Mono','SF Mono','Fira Code',ui-monospace,SFMono-Regular,Menlo,Consolas,monospace";

      for (var t = 0; t < tiers.length; t++) {
        var tier = tiers[t];
        for (var g = 1; g < chars.length; g++) {
          var ch = chars.charAt(g);
          atlasCtx.save();
          atlasCtx.setTransform(scale, 0, 0, scale, 0, 0);
          atlasCtx.font = fontSpec;
          atlasCtx.textAlign = "center";
          atlasCtx.textBaseline = "middle";
          atlasCtx.fillStyle = tier.fill;
          if (tier.blur > 0.25) {
            atlasCtx.shadowColor = tier.shadow;
            atlasCtx.shadowBlur = tier.blur;
          }
          var cx = (g * state.slotWPx) / scale + state.slotW * 0.5;
          var cy = (t * state.slotHPx) / scale + state.slotH * 0.5;
          atlasCtx.fillText(ch, cx, cy);
          atlasCtx.restore();
        }
      }
    }

    function measureAndResize() {
      if (state.destroyed) return;

      var w = container.clientWidth || root.innerWidth || 320;
      var h = container.clientHeight || root.innerHeight || 480;
      state.width = w;
      state.height = h;
      state.hasFinePointer = !!(finePointerMq && finePointerMq.matches);
      state.isMobile = w < 768 || !state.hasFinePointer;

      if (config.profile === "auto") {
        var reCap = detectDeviceCapabilities(state.hasFinePointer, w);
        state.saveData = reCap.saveData;
        state.detectedProfile = state.lowBattery ? "low" : reCap.profile;
        // Only downgrade automatically, never force upgrade if governor stepped down
        if (state.activeProfile === "high" && state.detectedProfile !== "high") {
          state.activeProfile = state.detectedProfile;
        } else if (state.activeProfile === "medium" && state.detectedProfile === "low") {
          state.activeProfile = "low";
        }
      } else {
        state.activeProfile = config.profile;
      }

      applyProfileClasses();
      var prof = getActiveProfileSettings();

      var rawDpr = root.devicePixelRatio || 1;
      state.dpr = clamp(rawDpr, 1, prof.maxDpr);
      state.resolutionScale = prof.resolutionScale;
      state.effectiveScale = clamp(state.dpr * state.resolutionScale, 0.65, prof.maxDpr);

      state.widthPx = Math.max(1, Math.round(w * state.effectiveScale));
      state.heightPx = Math.max(1, Math.round(h * state.effectiveScale));
      canvas.width = state.widthPx;
      canvas.height = state.heightPx;

      // Adapt cell dimensions smoothly for screen size and active profile
      var viewportScale = w < 480 ? 1.12 : w < 900 ? 1.04 : w >= 1920 ? 1.06 : 1.0;
      var effectiveDensity = clamp(config.density * prof.densityScale, 0.35, 1.8);
      var densityScale = 1 / Math.pow(effectiveDensity, 0.44);

      state.cellW = Math.max(9, Math.round(12 * viewportScale * densityScale));
      state.cellH = Math.max(12, Math.round(16 * viewportScale * densityScale));
      state.fontSize = Math.max(9, Math.round(state.cellW * 0.92));

      state.cols = Math.ceil(w / state.cellW) + 1;
      state.rows = Math.ceil(h / state.cellH) + 1;

      buildAtlas();

      // Precompute row & column coordinate LUTs (no inner-loop divisions)
      var cols = state.cols;
      var rows = state.rows;
      var invCols = 1 / Math.max(1, cols - 1);
      var invRows = 1 / Math.max(1, rows - 1);
      var aspect = w / Math.max(1, h);
      var ringAspect = Math.min(aspect, 1.45);
      var scale = state.effectiveScale;
      var padPx = state.padPx;

      if (state.colNx.length !== cols) {
        state.colNx = new Float32Array(cols);
        state.colAx = new Float32Array(cols);
        state.colDxSq = new Float32Array(cols);
        state.colDxPx = new Int32Array(cols);
      }
      for (var c = 0; c < cols; c++) {
        var nx = c * invCols;
        var dxCenter = (nx - 0.5) * ringAspect;
        state.colNx[c] = nx;
        state.colAx[c] = nx * aspect;
        state.colDxSq[c] = dxCenter * dxCenter;
        state.colDxPx[c] = Math.round(c * state.cellW * scale) - padPx;
      }

      if (state.rowNy.length !== rows) {
        state.rowNy = new Float32Array(rows);
        state.rowDySq = new Float32Array(rows);
        state.rowDyPx = new Int32Array(rows);
      }
      for (var r = 0; r < rows; r++) {
        var ny = r * invRows;
        var dyCenter = (ny - 0.44) * 0.85;
        state.rowNy[r] = ny;
        state.rowDySq[r] = dyCenter * dyCenter;
        state.rowDyPx[r] = Math.round(r * state.cellH * scale) - padPx;
      }

      var total = cols * rows;
      if (state.cellNoise.length !== total) {
        state.cellNoise = new Float32Array(total);
      }
      for (var rr = 0; rr < rows; rr++) {
        var rowOffset = rr * cols;
        for (var cc = 0; cc < cols; cc++) {
          state.cellNoise[rowOffset + cc] = hash2D(cc, rr);
        }
      }

      renderFrame(state.simTime);
    }

    function renderFrame(t) {
      if (state.destroyed || !state.widthPx || !state.heightPx) return;

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, state.widthPx, state.heightPx);

      var prof = getActiveProfileSettings();
      var cols = state.cols;
      var rows = state.rows;
      var aspect = state.width / Math.max(1, state.height);

      var charsLen = config.chars.length;
      var maxGlyphIdx = charsLen - 1;
      var effectiveDensity = clamp(config.density * prof.densityScale, 0.35, 1.8);
      var minEnergy = clamp(0.095 - (effectiveDensity - 1) * 0.06, 0.03, 0.32);
      var invEnergySpan = 1 / (1 - minEnergy);
      var glow = prof.glow;
      var glowBoost = 0.78 + glow * 0.22;
      var isLight = state.theme === "light";
      var isLowTier = state.tierCount <= 2;

      var slotWPx = state.slotWPx;
      var slotHPx = state.slotHPx;
      var cellNoise = state.cellNoise;
      var colNx = state.colNx;
      var colAx = state.colAx;
      var colDxSq = state.colDxSq;
      var colDxPx = state.colDxPx;
      var rowNy = state.rowNy;
      var rowDySq = state.rowDySq;
      var rowDyPx = state.rowDyPx;

      var useRing = prof.useRing;
      var useScan = prof.useScan;
      var scanPos = useScan ? ((t * 0.085) % 1.8) - 0.4 : -99;

      var pointerActive =
        prof.pointerGlow &&
        state.hasFinePointer &&
        !state.reducedMotion &&
        state.pointerStrength > 0.01;
      var pNx = pointerActive ? (state.pointerX / Math.max(1, state.width)) * aspect : 0;
      var pNy = pointerActive ? state.pointerY / Math.max(1, state.height) : 0;
      var pRadiusSq = 0.065;
      var pCutoffSq = pRadiusSq * 3.5;

      var t044 = t * 0.44;
      var t022 = t * 0.22;
      var t034 = t * 0.34;
      var t027 = t * 0.27;
      var t038 = t * 0.38;
      var t060 = t * 0.6;
      var t125 = t * 1.25;

      var lastAlphaStep = -1;

      for (var r = 0; r < rows; r++) {
        var ny = rowNy[r];
        var dySq = rowDySq[r];
        var dyPx = rowDyPx[r];
        var rowOffset = r * cols;
        var rowWave1 = fastCos(ny * 2.2 - t022);
        var rowWave2 = ny * 2.9 - t034;
        var rowWave3 = ny * 2.05;
        var rowScanBase = ny * 0.35 - scanPos;
        var pdy = pointerActive ? ny - pNy : 0;
        var pdySq = pdy * pdy;

        for (var c = 0; c < cols; c++) {
          var ax = colAx[c];
          var h = cellNoise[rowOffset + c];

          // Fast LUT multi-octave interference
          var w1 = fastSin(ax * 2.4 + t044 + rowWave1);
          var w2 = fastCos(rowWave2 + fastSin(ax * 1.9 + t027));
          var flow;
          if (isLowTier) {
            flow = (w1 * 0.55 + w2 * 0.45 + 1) * 0.5;
          } else {
            var w3 = fastSin((ax * 1.35 + rowWave3) * 2.2 - t038);
            flow = (w1 * 0.42 + w2 * 0.34 + w3 * 0.24 + 1) * 0.5;
          }

          var ring = 0;
          if (useRing) {
            var dist = Math.sqrt(colDxSq[c] + dySq);
            ring = fastCos(dist * 7.5 - t060) * 0.5 + 0.5;
          }

          var scan = 0;
          if (useScan) {
            var scanDist = colNx[c] * 0.65 + rowScanBase;
            if (scanDist > -0.34 && scanDist < 0.34) {
              scan = Math.exp(-(scanDist * scanDist) / 0.018);
            }
          }

          var pBoost = 0;
          if (pointerActive) {
            var pdx = ax - pNx;
            var pDistSq = pdx * pdx + pdySq;
            if (pDistSq < pCutoffSq) {
              pBoost = Math.exp(-pDistSq / pRadiusSq) * state.pointerStrength;
            }
          }

          var shimmer = fastSin(t125 + h * 62.83185) * 0.5 + 0.5;
          var energy = useRing
            ? flow * 0.56 + ring * 0.24 + scan * 0.32 + pBoost * 0.34 + (h - 0.5) * 0.09
            : flow * 0.72 + scan * 0.34 + (h - 0.5) * 0.1;

          if (energy < minEnergy) continue;
          if (energy > 1) energy = 1;

          var norm = (energy - minEnergy) * invEnergySpan;
          var glyphFloat = 1 + norm * (maxGlyphIdx - 1) + (shimmer > 0.85 ? 1 : 0);
          var glyphIdx = glyphFloat < 1 ? 1 : glyphFloat > maxGlyphIdx ? maxGlyphIdx : glyphFloat | 0;

          var tier = 0;
          var alpha = 0;

          if (isLowTier) {
            if (energy >= 0.54) {
              tier = 1;
              alpha = 0.16 + norm * 0.22;
            } else {
              tier = 0;
              alpha = 0.065 + norm * 0.12;
            }
          } else if (energy >= 0.83 || (shimmer > 0.965 && energy > 0.6 && scan + pBoost > 0.22)) {
            tier = 3;
            alpha = (0.36 + norm * 0.28) * glowBoost;
          } else if (energy >= 0.67 || scan > 0.55 || pBoost > 0.42) {
            tier = 2;
            alpha = (0.24 + norm * 0.26) * glowBoost;
          } else if (energy >= 0.47 || scan > 0.22) {
            tier = 1;
            alpha = 0.14 + norm * 0.2;
          } else {
            tier = 0;
            alpha = 0.055 + norm * 0.13;
          }

          if (isLight) {
            alpha *= 0.62;
          }

          var alphaStep = Math.min(12, Math.max(1, Math.round(alpha * 16)));
          if (alphaStep !== lastAlphaStep) {
            lastAlphaStep = alphaStep;
            ctx.globalAlpha = alphaStep / 16;
          }

          ctx.drawImage(
            atlasCanvas,
            glyphIdx * slotWPx,
            tier * slotHPx,
            slotWPx,
            slotHPx,
            colDxPx[c],
            dyPx,
            slotWPx,
            slotHPx
          );
        }
      }

      ctx.globalAlpha = 1;
    }

    function maybeDowngradeProfile(renderMs) {
      if (!config.adaptiveGovernor || config.profile !== "auto") return;
      state.avgRenderMs = state.avgRenderMs ? state.avgRenderMs * 0.85 + renderMs * 0.15 : renderMs;
      var budget = state.activeProfile === "high" ? 18 : state.activeProfile === "medium" ? 26 : 999;

      if (renderMs > budget) {
        state.slowStreak++;
      } else {
        state.slowStreak = Math.max(0, state.slowStreak - 1);
      }

      if (state.slowStreak >= 6 && state.avgRenderMs > budget * 0.9) {
        state.slowStreak = 0;
        state.avgRenderMs = 0;
        if (state.activeProfile === "high") {
          state.activeProfile = "medium";
          measureAndResize();
        } else if (state.activeProfile === "medium") {
          state.activeProfile = "low";
          measureAndResize();
        }
      }
    }

    function shouldAnimate() {
      var prof = getActiveProfileSettings();
      return (
        !state.destroyed &&
        !state.paused &&
        !state.reducedMotion &&
        !doc.hidden &&
        state.inViewport &&
        !state.loaderBlocking &&
        !prof.staticOnly
      );
    }

    function tick(now) {
      if (!shouldAnimate()) {
        state.rafId = 0;
        return;
      }

      state.rafId = root.requestAnimationFrame(tick);

      var prof = getActiveProfileSettings();
      var minInterval = 1000 / Math.max(1, prof.fps);
      if (state.lastDrawTime && now - state.lastDrawTime < minInterval) {
        return;
      }

      var dt = state.lastFrameTime ? (now - state.lastFrameTime) * 0.001 : 0.016;
      state.lastFrameTime = now;
      state.lastDrawTime = now;

      if (dt > 0.12) dt = 0.033;
      state.simTime += dt * config.speed;

      if (prof.pointerGlow && state.hasFinePointer) {
        state.pointerX += (state.pointerTargetX - state.pointerX) * 0.14;
        state.pointerY += (state.pointerTargetY - state.pointerY) * 0.14;
        state.pointerStrength += (state.pointerTargetStrength - state.pointerStrength) * 0.08;
      }

      var t0 = nowMs();
      renderFrame(state.simTime);
      maybeDowngradeProfile(nowMs() - t0);
    }

    function startLoop() {
      if (!shouldAnimate() || state.rafId) return;
      state.lastFrameTime = 0;
      state.lastDrawTime = 0;
      state.rafId = root.requestAnimationFrame(tick);
    }

    function stopLoop() {
      if (state.rafId) {
        root.cancelAnimationFrame(state.rafId);
        state.rafId = 0;
      }
    }

    function syncAnimationState() {
      if (shouldAnimate()) {
        startLoop();
      } else {
        stopLoop();
      }
    }

    function onResize() {
      clearTimeout(state.resizeTimer);
      state.resizeTimer = setTimeout(measureAndResize, 150);
    }

    function onVisibilityChange() {
      syncAnimationState();
    }

    function onPageHide() {
      stopLoop();
    }

    function onPageShow() {
      syncAnimationState();
    }

    function onMotionChange(e) {
      state.reducedMotion = !!(e && e.matches);
      if (state.reducedMotion) {
        stopLoop();
        renderFrame(state.simTime);
      } else {
        syncAnimationState();
      }
    }

    function onPointerMove(e) {
      var prof = getActiveProfileSettings();
      if (!prof.pointerGlow || !state.hasFinePointer || state.reducedMotion) return;
      var rect = container.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      state.pointerTargetX = ((e.clientX - rect.left) / rect.width) * state.width;
      state.pointerTargetY = ((e.clientY - rect.top) / rect.height) * state.height;
      if (state.pointerX < -1000) {
        state.pointerX = state.pointerTargetX;
        state.pointerY = state.pointerTargetY;
      }
      state.pointerTargetStrength = 1;
    }

    function onPointerLeave() {
      state.pointerTargetStrength = 0;
    }

    function syncChatClass() {
      var mainEl = doc.querySelector(".main");
      if (mainEl) {
        toggleClass(container, "is-chatting", mainEl.classList.contains("chatting"));
      }
    }

    // Observe theme changes on <html>
    var themeObserver = null;
    if (typeof root.MutationObserver === "function") {
      themeObserver = new root.MutationObserver(function (mutations) {
        for (var i = 0; i < mutations.length; i++) {
          if (mutations[i].attributeName === "data-theme") {
            var nextTheme = doc.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";
            if (nextTheme !== state.theme) {
              state.theme = nextTheme;
              buildAtlas();
              renderFrame(state.simTime);
            }
            break;
          }
        }
      });
      themeObserver.observe(doc.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    }

    // Pause while initial #loader covers the viewport
    var loaderObserver = null;
    if (loaderEl && typeof root.MutationObserver === "function") {
      loaderObserver = new root.MutationObserver(function () {
        var blocking = !loaderEl.classList.contains("hidden");
        if (blocking !== state.loaderBlocking) {
          state.loaderBlocking = blocking;
          syncAnimationState();
        }
      });
      loaderObserver.observe(loaderEl, { attributes: true, attributeFilter: ["class"] });
    }

    // Sync active-chat dimming class for browsers without CSS :has()
    var mainEl = doc.querySelector(".main");
    var chatObserver = null;
    if (mainEl && typeof root.MutationObserver === "function") {
      chatObserver = new root.MutationObserver(syncChatClass);
      chatObserver.observe(mainEl, { attributes: true, attributeFilter: ["class"] });
      syncChatClass();
    }

    var resizeObserver = null;
    if (typeof root.ResizeObserver === "function") {
      resizeObserver = new root.ResizeObserver(onResize);
      resizeObserver.observe(container);
    }

    var intersectionObserver = null;
    if (typeof root.IntersectionObserver === "function") {
      intersectionObserver = new root.IntersectionObserver(function (entries) {
        if (!entries || !entries.length) return;
        var vis = entries[0].isIntersecting !== false;
        if (vis !== state.inViewport) {
          state.inViewport = vis;
          syncAnimationState();
        }
      });
      intersectionObserver.observe(container);
    }

    // Conservative battery awareness (Chrome/Edge/Android; gracefully skipped elsewhere)
    var batteryRef = null;
    function onBatteryChange() {
      if (!batteryRef) return;
      var low = !batteryRef.charging && typeof batteryRef.level === "number" && batteryRef.level <= 0.25;
      if (low !== state.lowBattery) {
        state.lowBattery = low;
        if (config.profile === "auto") {
          measureAndResize();
          syncAnimationState();
        }
      }
    }
    if (root.navigator && typeof root.navigator.getBattery === "function") {
      try {
        root.navigator.getBattery().then(function (bat) {
          if (state.destroyed || !bat) return;
          batteryRef = bat;
          onBatteryChange();
          if (bat.addEventListener) {
            bat.addEventListener("chargingchange", onBatteryChange);
            bat.addEventListener("levelchange", onBatteryChange);
          }
        }).catch(function () {});
      } catch (err) {}
    }

    root.addEventListener("resize", onResize, { passive: true });
    root.addEventListener("pagehide", onPageHide, { passive: true });
    root.addEventListener("pageshow", onPageShow, { passive: true });
    doc.addEventListener("visibilitychange", onVisibilityChange);
    root.addEventListener("mousemove", onPointerMove, { passive: true });
    doc.addEventListener("mouseleave", onPointerLeave, { passive: true });

    if (motionMq) {
      if (motionMq.addEventListener) {
        motionMq.addEventListener("change", onMotionChange);
      } else if (motionMq.addListener) {
        motionMq.addListener(onMotionChange);
      }
    }

    measureAndResize();
    syncAnimationState();

    return {
      configure: function (next) {
        if (state.destroyed || !next || typeof next !== "object") return;
        config = mergeConfig(config, next);
        if (config.profile !== "auto") {
          state.activeProfile = config.profile;
        }
        measureAndResize();
        syncAnimationState();
      },
      setProfile: function (profileName) {
        if (profileName !== "auto" && profileName !== "high" && profileName !== "medium" && profileName !== "low") {
          return;
        }
        this.configure({ profile: profileName });
      },
      pause: function () {
        state.paused = true;
        stopLoop();
      },
      resume: function () {
        state.paused = false;
        syncAnimationState();
      },
      redraw: function () {
        renderFrame(state.simTime);
      },
      getConfig: function () {
        return mergeConfig(config, {});
      },
      getStats: function () {
        var prof = getActiveProfileSettings();
        return {
          profile: state.activeProfile,
          detectedProfile: state.detectedProfile,
          effectiveFps: prof.fps,
          avgRenderMs: Math.round(state.avgRenderMs * 100) / 100,
          cols: state.cols,
          rows: state.rows,
          dpr: state.dpr,
          resolutionScale: state.resolutionScale,
          paused: state.paused,
          hidden: !!doc.hidden,
          inViewport: state.inViewport,
          loaderBlocking: state.loaderBlocking,
          reducedMotion: state.reducedMotion,
          lowBattery: state.lowBattery
        };
      },
      destroy: function () {
        if (state.destroyed) return;
        state.destroyed = true;
        stopLoop();
        clearTimeout(state.resizeTimer);
        if (resizeObserver) resizeObserver.disconnect();
        if (intersectionObserver) intersectionObserver.disconnect();
        if (themeObserver) themeObserver.disconnect();
        if (loaderObserver) loaderObserver.disconnect();
        if (chatObserver) chatObserver.disconnect();
        if (batteryRef && batteryRef.removeEventListener) {
          batteryRef.removeEventListener("chargingchange", onBatteryChange);
          batteryRef.removeEventListener("levelchange", onBatteryChange);
        }
        root.removeEventListener("resize", onResize);
        root.removeEventListener("pagehide", onPageHide);
        root.removeEventListener("pageshow", onPageShow);
        doc.removeEventListener("visibilitychange", onVisibilityChange);
        root.removeEventListener("mousemove", onPointerMove);
        doc.removeEventListener("mouseleave", onPointerLeave);
        if (motionMq) {
          if (motionMq.removeEventListener) {
            motionMq.removeEventListener("change", onMotionChange);
          } else if (motionMq.removeListener) {
            motionMq.removeListener(onMotionChange);
          }
        }
        ctx.clearRect(0, 0, state.widthPx, state.heightPx);
        atlasCanvas.width = 0;
        atlasCanvas.height = 0;
      }
    };
  }

  function init() {
    if (root.UnknownAsciiBg && typeof root.UnknownAsciiBg.destroy === "function") {
      root.UnknownAsciiBg.destroy();
    }
    var custom = root.ASCII_BG_CONFIG && typeof root.ASCII_BG_CONFIG === "object" ? root.ASCII_BG_CONFIG : {};
    root.UnknownAsciiBg = createAsciiBackground(custom);
  }

  if (doc.readyState === "loading") {
    doc.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})(window, document);
