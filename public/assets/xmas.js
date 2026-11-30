/* Christmas decorations, until 6 January: a little hat on the logo and soft snow over the top of the page.
   The snow stays in the first band of the page (the hero, or the header band), stops when it scrolls out of view or the
   tab is hidden, can be switched off with the button in its corner (remembered in this browser), and does not run with
   prefers-reduced-motion: then only the hat shows. No inline styles or scripts (CSP): classes in style.css, sizes via CSSOM. */
(function () {
  "use strict";
  var now = new Date();
  if (now >= new Date(2027, 0, 7) || now < new Date(2026, 10, 1)) return;
  var KEY = "xmas-snow-off";
  var es = (document.documentElement.lang || "es").slice(0, 2) !== "en";
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function off() { try { return localStorage.getItem(KEY) === "1"; } catch (e) { return false; } }
  function setOff(v) { try { if (v) localStorage.setItem(KEY, "1"); else localStorage.removeItem(KEY); } catch (e) { /* private mode */ } }

  // --- the hat on the logo
  var SVGNS = "http://www.w3.org/2000/svg";
  function el(name, attrs) {
    var n = document.createElementNS(SVGNS, name);
    for (var k in attrs) n.setAttribute(k, attrs[k]);
    return n;
  }
  function hat() {
    var s = el("svg", { viewBox: "0 0 24 20", "class": "xmas-hat", "aria-hidden": "true", focusable: "false" });
    s.appendChild(el("path", { d: "M3 15 C5 8 10 3 16 2 C18 6 19 9 19.5 13 Z", fill: "#b8322a" }));
    s.appendChild(el("path", { d: "M16 2 C19 3 21 5 21.5 8", fill: "none", stroke: "#b8322a", "stroke-width": "2.4", "stroke-linecap": "round" }));
    s.appendChild(el("rect", { x: "1.5", y: "13", width: "20", height: "5", rx: "2.5", fill: "#f2eee6" }));
    s.appendChild(el("circle", { cx: "21.5", cy: "9", r: "2.4", fill: "#f2eee6" }));
    return s;
  }
  var brand = document.querySelector(".site-header .brand, header.top .brand");
  if (brand && !brand.querySelector(".xmas-hat")) {
    brand.classList.add("xmas-brand");
    brand.insertBefore(hat(), brand.firstChild);
  }
  if (reduce || !window.HTMLCanvasElement) return;

  // --- the snow
  var canvas = document.createElement("canvas");
  canvas.className = "xmas-snow";
  canvas.setAttribute("aria-hidden", "true");
  var btn = document.createElement("button");
  btn.type = "button";
  btn.className = "xmas-toggle";
  btn.textContent = "❄";
  document.body.appendChild(canvas);
  document.body.appendChild(btn);
  var ctx = canvas.getContext("2d");
  var flakes = [], W = 0, H = 0, dpr = 1, raf = 0, visible = true, light = false;

  function band() {
    var hero = document.querySelector(".hero, .page-hero, body.landing-on main > section, body.landing-on .landing > section");
    var head = document.querySelector(".site-header, header.top");
    var h = hero ? hero.getBoundingClientRect().bottom + window.scrollY : (head ? head.getBoundingClientRect().bottom + window.scrollY + 180 : 260);
    return Math.max(220, Math.min(h, 900));
  }
  function bgIsLight() {
    var hero = document.querySelector(".hero, .page-hero, body.landing-on main > section, body.landing-on .landing > section");
    if (!hero) return true;                 // no hero: no snow
    var n = hero;
    while (n) {
      var c = getComputedStyle(n).backgroundColor;
      var m = c && c.match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?/);
      if (m && (m[4] === undefined || +m[4] > 0.5)) return (0.299 * m[1] + 0.587 * m[2] + 0.114 * m[3]) > 150;
      n = n.parentElement;
    }
    return true;
  }
  function make(randomY) {
    var r = 0.8 + Math.random() * 1.9;
    return { x: Math.random() * W, y: randomY ? Math.random() * H : -6, r: r, vy: 0.18 + r * 0.16, vx: (Math.random() - 0.5) * 0.15,
             ph: Math.random() * 6.28, a: 0.45 + Math.random() * 0.45 };
  }
  function size() {
    W = document.documentElement.clientWidth;
    H = band();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.height = H + "px";
    btn.style.top = Math.max(84, Math.min(H, window.innerHeight) - 60) + "px";       // in the first screen, bottom right of the snow
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    light = bgIsLight();
    // snow only over a dark top (a hero); on a light page it would look like dust over the text, so only the hat stays
    canvas.classList.toggle("xmas-none", light);
    btn.classList.toggle("xmas-none", light);
    if (light) { stop(); ctx.clearRect(0, 0, W, H); }
    var n = Math.round(Math.min(70, Math.max(18, W / 22)));
    while (flakes.length < n) flakes.push(make(true));
    flakes.length = n;
  }
  function frame() {
    raf = 0;
    ctx.clearRect(0, 0, W, H);
    var col = light ? "92,112,124" : "242,238,230";
    for (var i = 0; i < flakes.length; i++) {
      var f = flakes[i];
      f.ph += 0.01;
      f.y += f.vy;
      f.x += f.vx + Math.sin(f.ph) * 0.18;
      if (f.y > H + 4) flakes[i] = f = make(false);
      if (f.x < -4) f.x = W + 4; else if (f.x > W + 4) f.x = -4;
      var fade = f.y > H * 0.7 ? Math.max(0, (H - f.y) / (H * 0.3)) : 1;     // no hard edge at the bottom of the band
      ctx.fillStyle = "rgba(" + col + "," + (f.a * fade * (light ? 0.7 : 1)).toFixed(3) + ")";
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, 6.2832);
      ctx.fill();
    }
    loop();
  }
  function loop() {
    if (!raf && visible && !light && !document.hidden && !off()) raf = requestAnimationFrame(frame);
  }
  function stop() { if (raf) { cancelAnimationFrame(raf); raf = 0; } }
  function label() {
    var isOff = off();
    btn.setAttribute("aria-pressed", isOff ? "false" : "true");
    btn.setAttribute("aria-label", isOff ? (es ? "Volver a poner la nieve" : "Turn the snow back on") : (es ? "Quitar la nieve" : "Turn off the snow"));
    btn.title = btn.getAttribute("aria-label");
    canvas.classList.toggle("is-off", isOff);
    btn.classList.toggle("is-off", isOff);
  }
  btn.addEventListener("click", function () {
    setOff(!off());
    label();
    if (off()) { stop(); ctx.clearRect(0, 0, W, H); } else loop();
  });
  document.addEventListener("visibilitychange", function () { if (document.hidden) stop(); else loop(); });
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(function (es_) { visible = es_[0].isIntersecting; if (visible) loop(); else stop(); }).observe(canvas);
  }
  var t = 0;
  function resize() { clearTimeout(t); t = setTimeout(function () { size(); loop(); }, 150); }
  window.addEventListener("resize", resize);
  window.addEventListener("hashchange", resize);           // SysAdmin Desks: the landing and the app have different tops
  window.addEventListener("load", resize);
  size();
  label();
  loop();
})();
