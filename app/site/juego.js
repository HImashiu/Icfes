// The landing's two hands-on sections: the goal slider («¿A cuánto le apuntas?») and the album page to fill.
(function () {
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // The goal: the owl rides the thumb, leans with the movement and cheers past 400.
  var rail = document.getElementById("aim"), dataEl = document.getElementById("aim-data");
  if (rail && dataEl) {
    var data = JSON.parse(dataEl.textContent), input = rail.querySelector("input"), num = rail.querySelector(".aim-n"), owl = rail.querySelector("svg.ow");
    var avg = document.getElementById("aim-avg"), pct = document.getElementById("aim-pct"), list = document.getElementById("aim-lv");
    var go = document.getElementById("aim-go"), goN = document.getElementById("aim-go-n"), last = 300, rest = 0;
    var levelAt = function (ls, s) { for (var i = 0; i < ls.length; i++) if (s <= ls[i][0]) return ls[i][1]; return ls[ls.length - 1][1]; };
    data.levels.forEach(function (t) {
      var li = document.createElement("li"); li.style.setProperty("--c", t[1]);
      li.appendChild(document.createTextNode(t[0])); li.appendChild(document.createElement("b")); list.appendChild(li);
    });
    var update = function () {
      var v = Number(input.value), a = Math.round(v / 5), p = data.below[v / 5];
      rail.style.setProperty("--p", v / 500);
      num.textContent = v; avg.textContent = a; pct.textContent = p + " %";
      input.setAttribute("aria-valuetext", v + " de 500: promedio de " + a + " por prueba. El " + p + " por ciento del país sacó menos.");
      [].forEach.call(list.children, function (li, i) {
        var b = li.querySelector("b"), l = levelAt(data.levels[i][2], a);
        if (b.textContent && b.textContent !== l) { li.classList.remove("up"); void li.offsetWidth; li.classList.add("up"); }
        b.textContent = l;
      });
      var goal = Math.max(100, v);
      goN.textContent = goal; go.href = "app/?empezar=1&meta=" + goal;
      if (!reduce && v !== last) {
        rail.style.setProperty("--lean", Math.max(-14, Math.min(14, (v - last) * 0.9)) + "deg");
        clearTimeout(rest); rest = setTimeout(function () { rail.style.setProperty("--lean", "0deg"); }, 130);
        if (owl) owl.classList.toggle("pose-party", v >= 400);
      }
      last = v;
    };
    input.addEventListener("input", update);
    update();
  }

  // The album: tap a lámina and it flies to its space, or drag it over the page.
  var table = document.getElementById("al-table"), page = document.getElementById("al-page");
  if (!table || !page) return;
  var count = document.getElementById("al-n"), done = document.getElementById("al-done"), stuck = 0;
  var slotOf = function (el) { return page.querySelector('.al-slot[data-n="' + el.getAttribute("data-n") + '"]'); };

  function stick(el) {
    var slot = slotOf(el);
    if (!slot || slot.classList.contains("full")) return;
    var focused = document.activeElement === el, a = el.getBoundingClientRect(), next = null;
    el.style.translate = ""; el.classList.remove("held"); slot.classList.remove("near");
    var gap = document.createElement("span"); gap.className = "al-gap";
    table.replaceChild(gap, el); slot.classList.add("full"); slot.appendChild(el);
    el.setAttribute("aria-label", el.getAttribute("aria-label").replace("Pegar la lámina", "Lámina pegada"));
    el.setAttribute("aria-disabled", "true"); el.tabIndex = -1;
    var b = el.getBoundingClientRect();
    if (!reduce && el.animate) {
      var dx = a.left + a.width / 2 - (b.left + b.width / 2), dy = a.top + a.height / 2 - (b.top + b.height / 2), s = a.width / b.width;
      el.style.zIndex = 9; el.style.position = "relative";
      el.animate([
        { transform: "translate(" + dx + "px," + dy + "px) scale(" + s + ")" },
        { transform: "translate(" + dx * 0.25 + "px," + (dy * 0.25 - 40) + "px) scale(" + s * 1.35 + ")", offset: 0.6 },
        { transform: "scale(0.92)", offset: 0.84 }, { transform: "none" }
      ], { duration: 560, easing: "cubic-bezier(0.3,0.7,0.3,1)" }).onfinish = function () { el.style.zIndex = ""; el.style.position = ""; };
    }
    stuck += 1; count.textContent = stuck;
    done.textContent = stuck === 6 ? "Las seis en su lugar." : "Van " + stuck + " de 6.";
    if (stuck === 6) {
      setTimeout(function () {
        table.classList.add("done");
        table.innerHTML = '<div class="al-win"><b>¡Página llena!</b><p>En la app son 33: cuatro por cada prueba y las de tus hitos.</p><a class="btn btn-ink" href="app/?empezar=1&amp;fuente=album">Empezar el mío</a></div>';
        if (focused) table.querySelector("a").focus({ preventScroll: true });
      }, reduce ? 0 : 620);
    } else next = focused && table.querySelector(".al-piece");
    if (next) next.focus({ preventScroll: true });
  }

  [].forEach.call(table.querySelectorAll(".al-piece"), function (el) {
    var id = null, sx = 0, sy = 0, moved = false;
    var over = function () { var r = el.getBoundingClientRect(), g = page.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2; return x > g.left - 40 && x < g.right + 40 && y > g.top - 40 && y < g.bottom + 40; };
    el.addEventListener("pointerdown", function (e) { if (el.tabIndex === -1) return; id = e.pointerId; sx = e.clientX; sy = e.clientY; moved = false; });
    el.addEventListener("pointermove", function (e) {
      if (e.pointerId !== id) return;
      var dx = e.clientX - sx, dy = e.clientY - sy;
      if (!moved && Math.abs(dx) + Math.abs(dy) < 7) return;
      if (!moved) { moved = true; el.classList.add("held"); try { el.setPointerCapture(id); } catch (err) {} }
      el.style.translate = dx + "px " + dy + "px";
      slotOf(el).classList.toggle("near", over());
    });
    var end = function (e) {
      if (e.pointerId !== id) return;
      id = null;
      if (!moved) return;
      if (e.type === "pointerup" && over()) stick(el);
      else { el.classList.remove("held"); el.style.translate = ""; slotOf(el).classList.remove("near"); }
    };
    el.addEventListener("pointerup", end); el.addEventListener("pointercancel", end);
    el.addEventListener("dragstart", function (e) { e.preventDefault(); });
    el.addEventListener("click", function (e) { if (moved) { moved = false; e.preventDefault(); return; } if (el.tabIndex !== -1) stick(el); });
  });
})();
