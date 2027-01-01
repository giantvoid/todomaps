(function () {
  if (new URLSearchParams(location.search).has("home")) return;
  if (!/(?:^|; )tm_signed_in=1(?:;|$)/.test(document.cookie)) {
    fetch("/api/me", { credentials: "include" })
      .then(function (response) {
        return response.ok ? response.json() : null;
      })
      .then(function (me) {
        if (me && me.authenticated) location.replace("/app");
      })
      .catch(function () {});
    return;
  }
  location.replace("/app");
})();
