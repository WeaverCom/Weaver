// Applies the saved appearance before the app loads, so the first paint has the right colors and font.
// The app takes over from here (src/ui/theme.ts, keep the two in sync). An external file because the
// app's CSP blocks inline scripts.
(function () {
  var a = {};
  var old = null;
  try {
    a = JSON.parse(localStorage.getItem("weaver.appearance") || "{}") || {};
    old = localStorage.getItem("weaver.theme");
  } catch (e) {}
  var one = function (v, allowed, fallback) {
    return allowed.indexOf(v) >= 0 ? v : fallback;
  };
  var cat = a.palette === "catppuccin";
  var mode = one(a.mode || old, ["system", "light", "dark"], "system");
  var dark = mode === "dark" || (mode === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  var el = document.documentElement.dataset;
  el.theme = dark ? "dark" : "light";
  el.look = dark
    ? one(a.night || (cat ? a.flavor || "mocha" : null), ["weaver", "frappe", "macchiato", "mocha"], "weaver")
    : one(a.day || (cat ? "latte" : null), ["weaver", "latte"], "weaver");
  el.font = one(a.font, ["storybook", "hyperlegible", "jetbrains", "maple"], "storybook");
  el.size = one(a.size, ["small", "normal", "large", "xlarge"], "normal");
  el.spacing = one(a.spacing, ["normal", "relaxed"], "normal");
  el.contrast = one(a.contrast, ["standard", "high"], "standard");
  var accent = one(a.accent, ["sea", "moss", "plum", "ember", "gold"], "");
  if (accent) el.appAccent = accent;
  el.radius = one(a.radius, ["sharp", "normal", "round"], "normal");
  el.motion = one(a.motion, ["system", "reduce"], "system");
  // Saved before the redesign: the old look's own cloth and stitched edges start over.
  var redesigned = Number(a.version) >= 2;
  el.cloth = one(!redesigned && a.cloth === "linen" ? "" : a.cloth, ["linen", "twill", "herringbone", "plain"], "plain");
  el.stitches = one(!redesigned && a.stitches === "on" ? "" : a.stitches, ["on", "off"], "off");
})();
