// /jugar/ (scripts/build-jugar.mjs): five questions, one tap each, then the result and the dare for a friend.
// The address carries the dare: ?r=<round>&s=<their hits>&de=<their name>. Events: jugar:start, jugar:answer, jugar:done.
(function () {
  "use strict";
  var D = document, body = D.body;
  var $ = function (id) { return D.getElementById(id); };
  var all = [].slice.call(D.querySelectorAll(".jg-q"));
  if (!all.length) return;
  var store = {
    get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) { /* blocked */ } }
  };
  var q = new URLSearchParams(location.search);
  var rounds = Number(all[all.length - 1].getAttribute("data-r"));
  var clamp = function (n) { return n >= 1 && n <= rounds ? n : 1; };
  var from = (q.get("de") || "").replace(/[<>]/g, "").trim().slice(0, 20);
  var theirs = /^[0-5]$/.test(q.get("s") || "") ? Number(q.get("s")) : null;
  var dared = theirs !== null;
  var round = clamp(dared || q.get("r") ? Number(q.get("r")) : (Number(store.get("condor:jugar")) || 0) % rounds + 1);
  var i = 0, hits = [], cards = [];
  var dots = [].slice.call(D.querySelectorAll(".jg-dots li"));
  var peek = $("jg-peek"), bar = $("jg-bar"), end = $("jg-end"), name = $("jg-name");

  // growth.js loads after this file; what happens before it is ready waits here.
  var waiting = [];
  function ev(n, x) {
    if (window.condorEv) return window.condorEv(n, x);
    waiting.push([n, x]);
    if (waiting.length === 1) var t = setInterval(function () {
      if (!window.condorEv) return;
      clearInterval(t);
      waiting.splice(0).forEach(function (e) { window.condorEv(e[0], e[1]); });
    }, 200);
  }
  function owl(mood) { peek.classList.remove("happy", "think"); void peek.offsetWidth; if (mood) peek.classList.add(mood); }
  function paint() {
    dots.forEach(function (d, n) {
      d.className = n < hits.length ? (hits[n] ? "ok" : "bad") : n === i ? "now" : "";
      d.textContent = n < hits.length ? (hits[n] ? "✓" : "✗") : String(n + 1);
    });
  }
  function show(focus) {
    all.forEach(function (c) { c.hidden = c !== cards[i]; });
    body.style.setProperty("--c", cards[i].style.getPropertyValue("--c"));
    bar.hidden = true;
    body.classList.remove("answered");
    owl(null);
    paint();
    if (!focus) return;
    window.scrollTo(0, 0);
    cards[i].querySelector(".jg-area").focus({ preventScroll: true });
  }
  function start(r, focus) {
    round = r; i = 0; hits = [];
    cards = all.filter(function (c) { return Number(c.getAttribute("data-r")) === r; });
    cards.forEach(function (c) { [].forEach.call(c.querySelectorAll(".jg-opt"), function (o) { o.disabled = false; o.className = "jg-opt"; }); });
    end.hidden = true;
    body.classList.toggle("playing", Boolean(focus));
    show(focus);
  }
  function answer(card, opt) {
    var key = card.getAttribute("data-key"), pick = opt.getAttribute("data-l"), right = pick === key;
    [].forEach.call(card.querySelectorAll(".jg-opt"), function (o) {
      var l = o.getAttribute("data-l");
      o.disabled = true;
      o.classList.add(l === key ? "right" : l === pick ? "wrong" : "off");
    });
    if (!hits.length) ev("jugar:start", { r: round, reto: dared ? 1 : 0 });
    hits.push(right);
    ev("jugar:answer", { r: round, i: i, ok: right });
    if (window.condorTrack) window.condorTrack("sample");
    paint();
    owl(right ? "happy" : "think");
    bar.className = "jg-bar " + (right ? "ok" : "bad");
    bar.querySelector("strong").textContent = right ? ["¡Eso!", "¡Correcto!", "¡Bien ahí!", "¡Uy, sí!", "¡Esa era!"][i] : "Casi";
    bar.querySelector("span").textContent = right ? hits.filter(Boolean).length + " de " + hits.length + " hasta ahora." : "La respuesta es la " + key + ".";
    $("jg-ok").textContent = i === 4 ? "Ver mi resultado" : "Siguiente";
    bar.hidden = false;
    body.classList.add("answered");
    $("jg-ok").focus({ preventScroll: true });
  }
  function link() {
    var n = name.value.replace(/[<>]/g, "").trim().slice(0, 20), ok = hits.filter(Boolean).length, ref = null;
    if (n) store.set("condor:first-name", n);
    try { ref = JSON.parse(store.get("condor:ref") || "null"); } catch (e) { /* none */ }
    var url = location.origin + "/jugar/?r=" + round + "&s=" + ok + (n ? "&de=" + encodeURIComponent(n) : "") + "&fuente=wa-jugar" + (ref && ref.code ? "&ref=" + encodeURIComponent(ref.code) : "");
    $("jg-wa").href = "https://wa.me/?text=" + encodeURIComponent("Acerté " + ok + " de 5 preguntas del ICFES. ¿Me ganas? " + url);
  }
  function finish() {
    var ok = hits.filter(Boolean).length, missed = null;
    store.set("condor:jugar", String(round));
    bar.hidden = true;
    body.classList.remove("answered");
    all.forEach(function (c) { c.hidden = true; });
    end.hidden = false;
    body.style.setProperty("--c", ok >= 3 ? "#C8F04A" : "#FFB547");
    $("jg-score").querySelector("b").textContent = String(ok);
    $("jg-verdict").textContent = ["Hoy empiezas", "Ya arrancaste", "Vas calentando", "Vas bien", "¡Qué nivel!", "¡Las cinco!"][ok];
    cards.forEach(function (c, n) {
      var li = $("jg-stamps").querySelector('[data-area="' + c.getAttribute("data-area") + '"]');
      li.className = hits[n] ? "ok" : "bad";
      li.querySelector("b").textContent = hits[n] ? "✓" : "✗";
      if (!hits[n] && !missed) missed = c;
    });
    var more = $("jg-more");
    more.textContent = missed ? "Practicar " + missed.getAttribute("data-name") : "Seguir practicando";
    more.href = "../app/?empezar=1&fuente=jugar" + (missed ? "&area=" + missed.getAttribute("data-area") : "");
    $("jg-why").textContent = "Hay más de 4.000 preguntas como estas. Entras gratis con tu cuenta de Google y tu avance queda guardado.";
    var vs = $("jg-vs");
    vs.hidden = !dared;
    if (dared) {
      var who = from || "Tu amigo";
      vs.textContent = ok > theirs ? "Le ganaste a " + (from || "tu amigo") + ", que acertó " + theirs + "." : ok === theirs ? "Empate con " + (from || "tu amigo") + "." : who + " acertó " + theirs + ". Pídele la revancha.";
    }
    name.value = name.value || store.get("condor:first-name") || "";
    link();
    owl(ok >= 3 ? "happy" : "think");
    window.scrollTo(0, 0);
    $("jg-score").focus({ preventScroll: true });
    ev("jugar:done", { r: round, ok: ok, reto: dared ? 1 : 0 });
  }

  all.forEach(function (card) {
    card.addEventListener("click", function (e) {
      var opt = e.target.closest(".jg-opt");
      if (opt && !opt.disabled) answer(card, opt);
    });
  });
  $("jg-ok").addEventListener("click", function () {
    body.classList.add("playing");
    if (i === 4) return finish();
    i += 1;
    show(true);
  });
  $("jg-next").addEventListener("click", function () { dared = false; start(round % rounds + 1, true); });
  name.addEventListener("input", link);
  if (dared) $("jg-from").textContent = (from || "Tu amigo") + " acertó " + theirs + " de 5. ¿Le ganas?";
  start(round, false);
})();
