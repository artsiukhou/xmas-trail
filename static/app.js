/* Xmas Trail — client. Progress is kept only in this browser (localStorage). */
(function () {
  "use strict";

  var STORE_KEY = "xmas-trail-v2"; // bump when the saved progress format changes

  // UI strings; any of them can be overridden from "texts" in the tasks file.
  var T = {
    title: "Рождественский квест",
    subtitle: "",
    welcome: "",
    namePrompt: "Как зовут вашу команду?",
    namePlaceholder: "Название команды",
    start: "Начать квест",
    taskOf: "Задание {n} из {total}",
    answerPlaceholder: "Ваш ответ",
    check: "Проверить",
    wrong: ["Не то… попробуйте ещё!", "Мимо! Ещё попытка?", "Хм, нет. Подумайте ещё 🤔"],
    hintBtn: "Взять подсказку",
    hintLeft: "осталось {n}",
    hintLabel: "Подсказка {n}:",
    correctTitle: "Верно!",
    correctText: "Отличная работа!",
    next: "Следующее задание →",
    finishBtn: "Посмотреть результат 🎉",
    finishTitle: "Ура! Квест пройден!",
    finishText: "Бегите к хозяевам за подарками 🎁",
    statTime: "время",
    statHints: "подсказки",
    minutes: "мин",
    restart: "Начать заново",
    restartConfirm: "Точно начать квест заново? Весь прогресс будет потерян.",
    notFound: "Это задание не найдено. Возможно, квест изменился.",
    offline: "Нет связи с сервером. Проверьте Wi‑Fi и попробуйте ещё раз."
  };

  var app = document.getElementById("app");

  // ------------------------------------------------------------ state

  function load() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY)) || {}; }
    catch (e) { return {}; }
  }
  function save(s) { localStorage.setItem(STORE_KEY, JSON.stringify(s)); }
  var state = load();

  // ------------------------------------------------------------ helpers

  function t(key, vars) {
    var s = T[key] || "";
    if (Array.isArray(s)) s = s[Math.floor(Math.random() * s.length)];
    for (var k in vars) s = s.split("{" + k + "}").join(vars[k]);
    return s;
  }

  function shake(input) {
    input.classList.remove("wrong");
    void input.offsetWidth; // restart the CSS animation
    input.classList.add("wrong");
  }

  // Tiny element builder: el("div", {class: "x"}, child, "text", ...)
  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      var v = attrs[k];
      if (v == null) continue;
      if (k === "class") node.className = v;
      else if (k.slice(0, 2) === "on") node.addEventListener(k.slice(2), v);
      else node.setAttribute(k, v);
    }
    for (var i = 2; i < arguments.length; i++) {
      var c = arguments[i];
      if (c == null) continue;
      node.appendChild(typeof c === "object" ? c : document.createTextNode(c));
    }
    return node;
  }

  function render() {
    app.innerHTML = "";
    for (var i = 0; i < arguments.length; i++) if (arguments[i]) app.appendChild(arguments[i]);
    window.scrollTo(0, 0);
  }

  function api(path, body) {
    var opts = body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {};
    return fetch(path, opts).then(function (r) {
      if (r.status === 404) { var e = new Error("not found"); e.notFound = true; throw e; }
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    });
  }

  function go(path, replace) {
    if (location.pathname !== path) history[replace ? "replaceState" : "pushState"]({}, "", path);
    route();
  }

  function footer() {
    if (!state.team) return null;
    return el("footer", null, el("button", {
      class: "btn-link", type: "button",
      onclick: function () {
        if (confirm(t("restartConfirm"))) { state = {}; save(state); go("/"); }
      }
    }, t("restart")));
  }

  function errorView(message) {
    render(el("div", { class: "card" }, el("p", null, message),
      el("button", { class: "btn-primary", type: "button", onclick: route }, "↻")), footer());
  }

  // ------------------------------------------------------------ screens

  function welcomeView() {
    if (state.done) return go("/done", true);
    if (state.team && state.current) return go("/t/" + state.current, true);

    var input = el("input", {
      type: "text", maxlength: 40, autocomplete: "off",
      placeholder: t("namePlaceholder"), "aria-label": t("namePrompt")
    });
    var form = el("form", {
      onsubmit: function (e) {
        e.preventDefault();
        var name = input.value.trim();
        if (!name) return shake(input);
        // The seed gives this team its own random task order (the server shuffles with it).
        var seed = Math.random().toString(36).slice(2);
        api("/api/meta?seed=" + seed).then(function (m) {
          state = { team: name, seed: seed, current: m.first, startedAt: Date.now(), hints: {} };
          save(state);
          go("/t/" + m.first);
        }).catch(function () { errorView(t("offline")); });
      }
    }, el("label", null, el("b", null, t("namePrompt"))), input,
       el("button", { class: "btn-primary", type: "submit" }, t("start")));

    render(
      el("div", { class: "hero" },
        el("div", { class: "tree" }, "🎄"),
        el("h1", null, t("title")),
        T.subtitle ? el("p", null, t("subtitle")) : null),
      el("div", { class: "card" },
        T.welcome ? el("p", { class: "text" }, t("welcome")) : null,
        form)
    );
  }

  function taskView(slug) {
    if (!state.team) return go("/", true);
    if (state.done) return go("/done", true);

    api("/api/task/" + encodeURIComponent(slug) + "?seed=" + state.seed).then(function (task) {
      state.current = task.slug;
      save(state);
      showTask(task);
    }).catch(function (e) {
      errorView(e.notFound ? t("notFound") : t("offline"));
    });
  }

  function showTask(task) {
    var shown = state.hints[task.slug] || 0;

    var baubles = el("div", { class: "baubles", "aria-hidden": "true" });
    for (var i = 1; i <= task.total; i++) {
      baubles.appendChild(el("span", { class: i < task.number ? "done" : i === task.number ? "now" : "" }));
    }

    var input = el("input", {
      class: "answer", type: "text", autocomplete: "off", autocapitalize: "characters", spellcheck: "false",
      inputmode: task.numeric ? "numeric" : null,
      placeholder: t("answerPlaceholder"), "aria-label": t("answerPlaceholder")
    });
    var feedback = el("p", { class: "feedback", role: "status" });
    var submit = el("button", { class: "btn-primary", type: "submit" }, t("check"));

    var form = el("form", {
      onsubmit: function (e) {
        e.preventDefault();
        var answer = input.value.trim();
        if (!answer) return input.focus();
        submit.disabled = true;
        api("/api/answer", { slug: task.slug, answer: answer, seed: state.seed }).then(function (res) {
          submit.disabled = false;
          if (res.correct) return onCorrect(res);
          feedback.textContent = t("wrong");
          shake(input);
          input.select();
        }).catch(function () {
          submit.disabled = false;
          feedback.textContent = t("offline");
        });
      }
    }, input, submit, feedback);

    // Hints are revealed one by one; how many were taken is remembered.
    var hintsBox = el("div", { class: "hints" });
    var hintBtn = el("button", { class: "btn-ghost", type: "button" });
    function drawHints() {
      hintsBox.innerHTML = "";
      for (var i = 0; i < shown; i++) {
        hintsBox.appendChild(el("div", { class: "hint" }, el("b", null, t("hintLabel", { n: i + 1 }) + " "), task.hints[i]));
      }
      var left = task.hints.length - shown;
      hintBtn.style.display = left > 0 ? "" : "none";
      hintBtn.textContent = "💡 " + t("hintBtn") + (task.hints.length > 1 ? " (" + t("hintLeft", { n: left }) + ")" : "");
    }
    hintBtn.addEventListener("click", function () {
      shown = Math.min(shown + 1, task.hints.length);
      state.hints[task.slug] = shown;
      save(state);
      drawHints();
    });
    drawHints();

    render(
      el("div", { class: "topbar" },
        el("span", { class: "team" }, "🎅 " + state.team),
        el("span", { class: "step" }, t("taskOf", { n: task.number, total: task.total }))),
      baubles,
      el("div", { class: "card" },
        task.text ? el("p", { class: "text" }, task.text) : null,
        task.instructions ? el("p", { class: "instructions" }, task.instructions) : null,
        form),
      task.hints.length ? el("div", { class: "card" }, hintsBox, hintBtn) : null,
      footer()
    );
  }

  function onCorrect(res) {
    if (res.next) {
      state.current = res.next;
    } else {
      state.done = true;
      state.finishedAt = Date.now();
    }
    save(state);
    confetti();

    var overlay = el("div", { class: "overlay" },
      el("div", { class: "card" },
        el("div", { class: "big" }, res.next ? "⭐" : "🎉"),
        el("h2", null, t("correctTitle")),
        el("p", null, t("correctText")),
        el("button", {
          class: "btn-primary", type: "button",
          onclick: function () { overlay.remove(); go(res.next ? "/t/" + res.next : "/done"); }
        }, res.next ? t("next") : t("finishBtn"))));
    document.body.appendChild(overlay);
    overlay.querySelector("button").focus();
  }

  function doneView() {
    if (!state.team) return go("/", true);
    if (!state.done) return go(state.current ? "/t/" + state.current : "/", true);

    var mins = Math.max(1, Math.round((state.finishedAt - state.startedAt) / 60000));
    var hints = 0;
    for (var k in state.hints) hints += state.hints[k];

    render(
      el("div", { class: "card finish" },
        el("div", { class: "big" }, "🎁"),
        el("h2", null, t("finishTitle")),
        el("p", { class: "text" }, el("b", null, state.team), "!"),
        el("p", { class: "text" }, t("finishText")),
        el("div", { class: "stats" },
          el("div", null, el("b", null, mins + " " + t("minutes")), t("statTime")),
          el("div", null, el("b", null, hints), t("statHints")))),
      footer()
    );
    setTimeout(confetti, 300);
  }

  // ------------------------------------------------------------ router

  function route() {
    var p = location.pathname;
    if (p.indexOf("/t/") === 0) return taskView(decodeURIComponent(p.slice(3)));
    if (p === "/done") return doneView();
    return welcomeView();
  }
  window.addEventListener("popstate", route);

  // ------------------------------------------------------------ decorations

  function garland() {
    var g = document.querySelector(".garland");
    var colors = ["#ff3b3b", "#ffd23f", "#3bd16f", "#3bb8ff", "#ff7ad9"];
    var n = Math.max(8, Math.floor(window.innerWidth / 38));
    for (var i = 0; i < n; i++) {
      var b = document.createElement("i");
      b.style.setProperty("--c", colors[i % colors.length]);
      b.style.setProperty("--d", (i % 3) * 0.5 + "s");
      g.appendChild(b);
    }
  }

  var reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function snow() {
    if (reduceMotion) return;
    var c = document.getElementById("snow"), ctx = c.getContext("2d"), flakes = [];
    function resize() { c.width = innerWidth; c.height = innerHeight; }
    resize(); addEventListener("resize", resize);
    for (var i = 0; i < 70; i++) flakes.push({
      x: Math.random() * innerWidth, y: Math.random() * innerHeight,
      r: Math.random() * 2.5 + 0.8, s: Math.random() * 0.6 + 0.3, w: Math.random() * Math.PI * 2
    });
    (function tick() {
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.fillStyle = "rgba(255,255,255,.8)";
      flakes.forEach(function (f) {
        f.y += f.s; f.w += 0.01; f.x += Math.sin(f.w) * 0.4;
        if (f.y > c.height + 5) { f.y = -5; f.x = Math.random() * c.width; }
        ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2); ctx.fill();
      });
      requestAnimationFrame(tick);
    })();
  }

  function confetti() {
    if (reduceMotion) return;
    var c = document.getElementById("confetti"), ctx = c.getContext("2d");
    c.width = innerWidth; c.height = innerHeight;
    var colors = ["#c8102e", "#e8b931", "#1f6f4a", "#ffffff", "#3bb8ff"], parts = [];
    for (var i = 0; i < 140; i++) parts.push({
      x: c.width / 2, y: c.height * 0.45,
      vx: (Math.random() - 0.5) * 14, vy: Math.random() * -14 - 4,
      size: Math.random() * 7 + 4, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.3,
      color: colors[i % colors.length]
    });
    var start = performance.now();
    (function tick(now) {
      ctx.clearRect(0, 0, c.width, c.height);
      parts.forEach(function (p) {
        p.vy += 0.35; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.rot += p.vr;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        ctx.fillStyle = p.color; ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
        ctx.restore();
      });
      if (now - start < 2500) requestAnimationFrame(tick);
      else ctx.clearRect(0, 0, c.width, c.height);
    })(start);
  }

  // ------------------------------------------------------------ start

  garland();
  snow();
  api("/api/meta").then(function (m) {
    for (var k in m.texts) T[k] = m.texts[k];
    document.title = t("title");
    route();
  }).catch(function () { errorView(t("offline")); });
})();
