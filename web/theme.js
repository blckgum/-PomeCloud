(function () {
  var modeKey = "hly_mode";
  var themeKey = "hly_theme";
  var bgKey = "hly_mountains";
  var moodKey = "hly_mood";
  var glassKey = "hly_glass";
  var levelKey = glassKey + "_level";
  var defaultLevel = 2;
  var level = String(defaultLevel);
  var validThemes = {
    burgundy: 1,
    tianshan: 1,
    pine: 1,
    amber: 1,
    ink: 1,
    modu: 1,
  };
  var mode = "light";
  var theme = "burgundy";
  var mountains = "on";
  var mood = "on";
  var glass = "on";
  // Keep the six system palettes intact when a textile is selected.
  var textiles = {
    "etles": { title:"米白丝绸", theme:"amber" },
    "etles-garnet": { title:"石榴红", theme:"burgundy" },
    "etles-lapis": { title:"靛青蓝", theme:"tianshan" },
    "etles-jade": { title:"孔雀绿", theme:"pine" }
  };
  window.pomeTextiles = textiles;
  var backdrop = "theme";
  try {
    var savedMode = localStorage.getItem(modeKey);
    if (savedMode === "dark") mode = "dark";
    var savedTheme = localStorage.getItem(themeKey);
    if (savedTheme && validThemes[savedTheme]) theme = savedTheme;
    var storedScene = localStorage.getItem("hly_backdrop");
    if (Object.prototype.hasOwnProperty.call(textiles, storedScene)) backdrop = storedScene;
    var savedBg = localStorage.getItem(bgKey);
    if (savedBg === "off") mountains = "off";
    var savedMood = localStorage.getItem(moodKey);
    if (savedMood === "off") mood = "off";
    var savedLevel = localStorage.getItem(levelKey);
    if (/^[1234]$/.test(savedLevel)) level = savedLevel;
    var savedGlass = localStorage.getItem(glassKey);
    if (savedGlass === "off") glass = "off";
    for (var key of ["motion", "transparency"]) {
      if (localStorage.getItem("hly_" + key) === "reduce")
        document.documentElement.dataset[key] = "reduce";
    }
  } catch (e) {}
  var root = document.documentElement;
  root.setAttribute("data-mode", mode);
  root.dataset.backdrop = backdrop;
  root.setAttribute("data-theme", textiles[backdrop] ? textiles[backdrop].theme : theme);
  root.setAttribute("data-mountains", mountains);
  root.setAttribute("data-mood", mood);
  window.pomeGlass = { levelKey: levelKey, defaultLevel: defaultLevel };
  root.setAttribute("data-glass-level", level);
  root.setAttribute("data-glass", glass);
  var cs = document.querySelector('meta[name="color-scheme"]');
  if (cs) cs.setAttribute("content", mode === "dark" ? "dark only" : "light only");
  var tc = document.querySelector('meta[name="theme-color"]');
  if (tc) tc.setAttribute("content", mode === "dark" ? "#121012" : "#F6F4F4");
})();
