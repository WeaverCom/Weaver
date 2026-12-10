// Weaver moved from /Weaver/ to the root of the site. Same origin, so saved data comes along.
// Keeps the rest of the address (path, ?query, #hash), e.g. a shared link with an invite in the hash.
(function () {
  var rest = location.pathname.replace(/^\/Weaver(\/|$)/i, "/");
  location.replace(location.origin + rest + location.search + location.hash);
})();
