/* SysAdmin Desks by IGG - scenario engine.
   Pure logic, no DOM: the browser app and the Node tests use the same code.
   A scenario is data (see docs/scenario-format.md): a ticket, a simulated machine, command rules that read and change a small state,
   a goal, and the elements a good work note must contain. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.SDEngine = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  function norm(s) {
    return String(s || "").trim().replace(/\s+/g, " ");
  }

  function fold(s) {
    return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  }

  function t(value, lang) {
    if (value == null) return "";
    if (typeof value === "string") return value;
    return value[lang] || value.en || "";
  }

  // {user}, {host} and {domain} come from the machine; {$1}…{$9} (v0.8) are the groups the rule's `match` captured
  function fill(text, sc, groups) {
    const m = sc.machine || {};
    return text.replace(/\{(user|host|domain)\}/g, (_, k) => m[k] || "").replace(/\{\$([1-9])\}/g, (_, n) => (groups && groups[n]) || "");
  }

  function lines(value, lang, sc, groups) {
    const text = Array.isArray(value) ? value.join("\n") : t(value, lang);
    return text === "" ? [] : fill(text, sc, groups).split("\n");
  }

  function when(cond, state, negate) {
    if (!cond) return true;
    return Object.keys(cond).every((k) => (state[k] === cond[k]) !== Boolean(negate));
  }

  // v0.7a: the network desks (sc.net) run their console through the device CLI simulator (netcli.js)
  function NET() {
    if (typeof module === "object" && module.exports) return require("./netcli.js");
    return (typeof self !== "undefined" ? self : this).SDNet;
  }
  // the flags a network desk reads from the devices (sc.net.flags: {flag: check}), recomputed after every command
  function deriveNet(sess) {
    const f = (sess.sc.net || {}).flags || {};
    Object.keys(f).forEach((k) => { sess.state[k] = NET().check(sess.net, f[k]); });
  }

  // v0.7b: the desks closed with a shipment (sc.ship) use the shipments tool (shipping.js): `ship ...` lines, and flags read from the shipments
  function SHIP() {
    if (typeof module === "object" && module.exports) return require("./shipping.js");
    return (typeof self !== "undefined" ? self : this).SDShip;
  }
  function deriveShip(sess) {
    const f = (sess.sc.ship || {}).flags || {};
    Object.keys(f).forEach((k) => { sess.state[k] = SHIP().check(sess.ships, f[k]); });
  }

  function createSession(sc, lang) {
    const sess = {
      sc: sc,
      lang: lang || "en",
      state: Object.assign({}, sc.state || {}),
      history: [],
      used: new Set(),
      hints: 0,
      unknown: 0,
      resolved: false,
      resolvedAt: null,
      gui: 0,            // actions run from the ticket page instead of the console
      failedCloses: 0,   // times the ticket was closed before it was fixed
    };
    if (sc.net) {
      const N = NET();
      sess.net = N.createNet(sc.net.setup);
      if (sc.net.flow) sess.net.flow = Object.assign({}, sc.net.flow);
      sess.term = N.terminal(sess.net);
      deriveNet(sess);
    }
    if (sc.ship) {
      sess.ships = SHIP().createStore({ ticket: sc.ticket.id });
      deriveShip(sess);
    }
    return sess;
  }

  function prompt(sess) {
    if (sess.net) return NET().prompt(sess.term);
    const m = sess.sc.machine || {};
    return fill(m.prompt || "PS C:\\> ", sess.sc);
  }

  const BUILTIN = {
    help: {
      en: [
        "This is a guided simulation of a support desk. Type the commands you would use on a real machine.",
        "  hint          show the next hint (costs points)",
        "  clear / cls   clear the screen",
        "  ticket        show the ticket again",
        "Commands are not case-sensitive. Arrow up/down repeats earlier commands.",
      ],
      es: [
        "Esto es una simulación guiada de un puesto de soporte. Escribe los comandos que usarías en un equipo real.",
        "  hint          muestra la siguiente pista (resta puntos)",
        "  clear / cls   limpia la pantalla",
        "  ticket        vuelve a mostrar el ticket",
        "Los comandos no distinguen mayúsculas. Flecha arriba/abajo repite comandos anteriores.",
      ],
    },
  };

  /* v0.16: in a bash desk, the command-line tools of the DevOps desks answer a line the desk does not model like themselves (an unknown
     subcommand, a host pattern that matches nothing), instead of bash saying the tool does not exist */
  const KUBECTL = "get describe logs apply create delete edit patch replace rollout scale autoscale set label annotate expose run exec cp port-forward top cordon uncordon drain taint explain diff config cluster-info api-resources api-versions version auth events debug wait certificate".split(" ");
  const TERRAFORM = "init validate plan apply destroy console fmt force-unlock get graph import login logout metadata output providers refresh show state taint test untaint version workspace".split(" ");
  const JENKINS = "build console list-jobs get-job who-am-i help version list-plugins list-credentials update-credentials-by-xml enable-job disable-job stop-builds".split(" ");
  const BASH_TOOLS = {
    kubectl: (a) => (KUBECTL.includes(a[1]) ? ["Error from server (NotFound): the server could not find the requested resource"]
      : ['error: unknown command "' + (a[1] || "") + '" for "kubectl"', "Run 'kubectl --help' for usage."]),
    terraform: (a) => (TERRAFORM.includes(a[1]) ? ["╷", "│ Error: Invalid arguments for \"terraform " + a[1] + "\"", "│", "│ Run \"terraform " + a[1] + " -help\" for the options.", "╵"]
      : ['Terraform has no command named "' + (a[1] || "") + '".', "", "To see all of Terraform's top-level commands, run:", "  terraform -help"]),
    ansible: (a) => ["[WARNING]: Could not match supplied host pattern, ignoring: " + (a[1] || ""), "[WARNING]: No hosts matched, nothing to do"],
    "ansible-playbook": (a) => ["usage: ansible-playbook [-h] [--version] [-v] [-k] [-u REMOTE_USER] [-b] [-K] [-i INVENTORY] [-l SUBSET] playbook [playbook ...]",
      "ansible-playbook: error: unrecognized arguments: " + a.slice(1).join(" ")],
    "jenkins-cli": (a) => (JENKINS.includes(a[1]) ? ["ERROR: Unexpected arguments; see 'jenkins-cli help " + a[1] + "'"] : ["ERROR: No such command " + (a[1] || "") + ".", "Available commands are listed by 'jenkins-cli help'."]),
    "nvidia-smi": () => ["Invalid combination of input arguments. Please run 'nvidia-smi -h' for help."],
  };

  /* v0.17: a decision case (machine.shell "case", career levels 7-10): a case file read with its own commands instead of a system console */
  const CASE_HELP = {
    en: ["Case file commands:", "  docs            list the documents in the case file", "  open <doc>      read a document (by name or number)",
      "  ask <who>       ask a stakeholder (ask on its own lists them)", "  options         compare the options side by side", "  option <id>     one option in detail",
      "  decide <id>     record your decision", "  plan            the plan of the option you decided", "  review          check the decision against the requirements in the file"],
    es: ["Comandos del expediente:", "  docs            lista los documentos del expediente", "  open <doc>      lee un documento (por nombre o número)",
      "  ask <quién>     pregunta a una parte interesada (ask solo, la lista)", "  options         compara las opciones lado a lado", "  option <id>     una opción en detalle",
      "  decide <id>     registra tu decisión", "  plan            el plan de la opción que decidiste", "  review          comprueba la decisión frente a los requisitos del expediente"],
  };

  function notRecognised(cmd, sc) {
    const word = cmd.split(" ")[0];
    if ((sc.machine || {}).shell === "case") return [word + ": not a case file command. Type help to see them."];
    if ((sc.machine || {}).shell === "bash") {
      const tool = BASH_TOOLS[word.toLowerCase()];
      return tool ? tool(cmd.split(" ")) : [word + ": command not found"];
    }
    // v0.13: an IBM i (AS400) 5250 command line
    if ((sc.machine || {}).shell === "ibmi") return ["CPD0030: Command " + word.toUpperCase() + " in library *LIBL not found."];
    // v0.14: an HPE Aruba (ArubaOS-Switch / ProCurve) switch console
    if ((sc.machine || {}).shell === "procurve") return ["Invalid input: " + word];
    // v0.14: a Dell iDRAC SSH session (racadm>> prompt)
    if ((sc.machine || {}).shell === "racadm") return ["ERROR: Invalid subcommand specified."];
    // v0.14: a MikroTik RouterOS terminal and a Cisco IOS switch console without the network simulator
    if ((sc.machine || {}).shell === "routeros") return ["bad command name " + word + " (line 1 column 1)"];
    if ((sc.machine || {}).shell === "ios") return ["% Invalid input detected at '^' marker."];
    return [
      word + " : The term '" + word + "' is not recognized as the name of a cmdlet, function, script file, or operable program.",
      "Check the spelling of the name, or if a path was included, verify that the path is correct and try again.",
    ];
  }

  /* Runs one command. Returns {lines:[{text, kind}], clear, ticket, resolvedNow}.
     kind: "out" (console output), "say" (narration in the user's language), "err", "event", "ok". */
  function run(sess, input, opts) {
    const sc = sess.sc;
    const lang = sess.lang;
    const cmd = norm(input);
    const res = { lines: [], clear: false, ticket: false, resolvedNow: false };
    if (!cmd) return res;
    sess.history.push(cmd);
    const low = cmd.toLowerCase();

    if (low === "clear" || low === "cls") { res.clear = true; return res; }
    if (low === "help" || (low === "?" && !(sess.net && NET().depth(sess.term)))) {
      BUILTIN.help[lang === "es" ? "es" : "en"].concat((sc.machine || {}).shell === "case" ? CASE_HELP[lang === "es" ? "es" : "en"] : [])
        .forEach((x) => res.lines.push({ text: x, kind: "say" }));
      return res;
    }
    if (low === "ticket") { res.ticket = true; return res; }
    if (low === "hint") {
      const hs = sc.hints || [];
      if (sess.hints < hs.length) {
        res.lines.push({ text: (lang === "es" ? "Pista " : "Hint ") + (sess.hints + 1) + "/" + hs.length + ": " + t(hs[sess.hints], lang), kind: "say" });
        sess.hints += 1;
      } else {
        res.lines.push({ text: lang === "es" ? "No quedan más pistas." : "No more hints.", kind: "say" });
      }
      return res;
    }

    // events fire on the command after the one that armed them (e.g. "the account locks again")
    (sc.events || []).forEach((ev) => {
      if (when(ev.when, sess.state, false)) {
        Object.assign(sess.state, ev.set || {});
        lines(ev.say, lang, sc).forEach((x) => res.lines.push({ text: x, kind: "event" }));
      }
    });

    // v0.7b: `ship ...` goes to the shipments tool (on the workstation, never inside a device CLI); ticket-page buttons always reach it
    const o = opts || {};
    if (sc.ship && /^ship(\s|$)/i.test(cmd) && (!sess.net || o.local || (!o.term && NET().depth(sess.term) === 0))) return runShip(sess, cmd, res);
    if (sc.net) return runNet(sess, cmd, res, o);

    const rule = (sc.commands || []).find((r) => r.match && new RegExp(r.match, "i").test(cmd) && when(r.when, sess.state, false) &&
      !(r.unless && when(r.unless, sess.state, false)));
    if (!rule) {
      sess.unknown += 1;
      notRecognised(cmd, sc).forEach((x) => res.lines.push({ text: x, kind: "err" }));
      return res;
    }
    if (rule.id) sess.used.add(rule.id);
    const groups = new RegExp(rule.match, "i").exec(cmd);
    lines(rule.out, lang, sc, groups).forEach((x) => res.lines.push({ text: x, kind: rule.error ? "err" : "out" }));
    Object.assign(sess.state, rule.set || {});
    lines(rule.say, lang, sc, groups).forEach((x) => res.lines.push({ text: x, kind: "say" }));
    if (sc.ship) deriveShip(sess);

    if (!sess.resolved && goalMet(sc, sess.state)) {
      sess.resolved = true;
      sess.resolvedAt = sess.history.length;
      res.resolvedNow = true;
      lines(sc.resolved, lang, sc).forEach((x) => res.lines.push({ text: x, kind: "ok" }));
    }
    return res;
  }

  /* A network desk: scenario rules with a `match` run on your workstation (or anywhere with `anywhere: true`, like the on-site
     requests); everything else goes to the device CLI you are connected to. Then the rules with `on` react to what the device did
     (its tags: "show logging", "no shutdown Gi1/0/14", "debug flow allowed 12"...), and the flags are read again from the devices.
     opts.term runs the line on another terminal over the same net (the network room's CLI); opts.local runs a ticket-page action. */
  function applyRule(sess, rule, res) {
    const sc = sess.sc;
    if (rule.id) sess.used.add(rule.id);
    lines(rule.out, sess.lang, sc).forEach((x) => res.lines.push({ text: x, kind: rule.error ? "err" : "out" }));
    (rule.net || []).forEach((op) => NET().apply(sess.net, Object.assign({ live: true }, op)));
    Object.assign(sess.state, rule.set || {});
    lines(rule.say, sess.lang, sc).forEach((x) => res.lines.push({ text: x, kind: "say" }));
  }
  function runNet(sess, cmd, res, opts) {
    const sc = sess.sc;
    const N = NET();
    const term = opts.term || sess.term;
    const ok = (r) => when(r.when, sess.state, false) && !(r.unless && when(r.unless, sess.state, false));
    const atDesk = !opts.term && (opts.local || N.depth(term) === 0);
    const rule = (sc.commands || []).find((r) => r.match && (r.anywhere ? !opts.term : atDesk) && new RegExp(r.match, "i").test(cmd) && ok(r));
    let tags = [];
    if (rule) {
      applyRule(sess, rule, res);
      deriveNet(sess);
      if (sc.ship) deriveShip(sess);
    } else {
      const r = N.exec(term, cmd, { lang: sess.lang });
      if (r.unknown) sess.unknown += 1;
      r.lines.forEach((l) => res.lines.push(l));
      tags = r.tags;
      deriveNet(sess);
      // what the device did: the first matching `on` rule for each tag
      tags.forEach((tg) => {
        const hit = (sc.commands || []).find((x) => x.on && (!x.dev || x.dev === tg.dev) && new RegExp(x.on, "i").test(tg.tag) && ok(x));
        if (hit) { applyRule(sess, hit, res); deriveNet(sess); }
      });
    }
    res.prompt = N.prompt(term);
    res.tags = tags;
    if (!sess.resolved && goalMet(sc, sess.state)) {
      sess.resolved = true;
      sess.resolvedAt = sess.history.length;
      res.resolvedNow = true;
      lines(sc.resolved, sess.lang, sc).forEach((x) => res.lines.push({ text: x, kind: "ok" }));
    }
    return res;
  }

  /* A shipments line: the tool answers, then the desk's rules with `on` react to its tags ("ship submit rma escrow",
     "ship state rma transit", "ship mark 3FJ7WR3 stock"...), like the network desks react to a device. res.shipMs is the simulated time
     the step took (the app charges it to the SLA unless the ticket is pending) and res.ship the shipment it touched. */
  function runShip(sess, cmd, res) {
    const sc = sess.sc;
    const r = SHIP().exec(sess.ships, cmd, { lang: sess.lang });
    if (r.unknown) sess.unknown += 1;
    r.lines.forEach((l) => res.lines.push(l));
    res.shipMs = r.ms;
    res.ship = r.ship;
    res.tags = r.tags;
    deriveShip(sess);
    if (sess.net) deriveNet(sess);
    const ok = (x) => when(x.when, sess.state, false) && !(x.unless && when(x.unless, sess.state, false));
    r.tags.forEach((tg) => {
      const hit = (sc.commands || []).find((x) => x.on && !x.dev && new RegExp(x.on, "i").test(tg) && ok(x));
      if (hit) { applyRule(sess, hit, res); deriveShip(sess); if (sess.net) deriveNet(sess); }
    });
    if (sess.net) res.prompt = NET().prompt(sess.term);
    if (!sess.resolved && goalMet(sc, sess.state)) {
      sess.resolved = true;
      sess.resolvedAt = sess.history.length;
      res.resolvedNow = true;
      lines(sc.resolved, sess.lang, sc).forEach((x) => res.lines.push({ text: x, kind: "ok" }));
    }
    return res;
  }

  function goalMet(sc, state) {
    return Object.keys(sc.goal || {}).every((k) => state[k] === sc.goal[k]);
  }

  /* Progress through the scenario's stages (investigate, fix, verify), from the flags in the state. */
  function stages(sess) {
    return (sess.sc.stages || []).map((st) => ({ id: st.id, label: st.label, done: when(st.when, sess.state, false) }));
  }

  /* A work note is checked for the elements an engineer reading the ticket later needs: cause, fix, verification... */
  function checkNote(sc, text, lang) {
    const f = fold(text);
    const out = { found: [], missing: [], words: f.split(/\s+/).filter(Boolean).length };
    (sc.note || []).forEach((el) => {
      const hit = el.any.some((w) => f.indexOf(fold(w)) !== -1);
      (hit ? out.found : out.missing).push(t(el.label, lang));
    });
    return out;
  }

  /* 100 points: -10 per hint, -2 per unrecognised command after the first three, -10 per missing note element, -10 for a note under 15 words. */
  function score(sess, note) {
    let s = 100 - 10 * sess.hints - 2 * Math.max(0, sess.unknown - 3);
    if (note) {
      s -= 10 * note.missing.length;
      if (note.words < 15) s -= 10;
    }
    s = Math.max(0, Math.min(100, s));
    return { points: s, stars: s >= 90 ? 3 : s >= 70 ? 2 : s >= 40 ? 1 : 0 };
  }

  /* ---------- the ticket page (v0.2): SLA, resolution codes, requester and asset cards, actions, three-level result */

  // minutes from "Assign to me" to closing the ticket
  const SLA = { P1: 20, P2: 30, P3: 45 };
  function sla(sc) { return SLA[sc.ticket.priority] || 45; }

  const CODES = [
    { id: "cause-removed", label: { en: "Root cause removed", es: "Causa raíz eliminada" } },
    { id: "config-fixed", label: { en: "Configuration corrected", es: "Configuración corregida" } },
    { id: "capacity", label: { en: "Space or quota freed", es: "Espacio o cuota liberados" } },
    { id: "compliance", label: { en: "Device brought into compliance", es: "Dispositivo puesto en cumplimiento" } },
    { id: "workaround", label: { en: "Workaround applied", es: "Solución temporal aplicada" } },
    { id: "hardware", label: { en: "Hardware repaired, replaced or returned", es: "Hardware reparado, sustituido o devuelto" } },
    { id: "user-guidance", label: { en: "User guidance", es: "Orientación al usuario" } },
    { id: "no-fault", label: { en: "No fault found", es: "Sin incidencia" } },
    { id: "decision", label: { en: "Decision documented and justified", es: "Decisión documentada y justificada" } },   // v0.17: decision cases
  ];
  function codeLabel(id, lang) {
    const c = CODES.find((x) => x.id === id);
    return c ? t(c.label, lang) : "";
  }

  // a card field is a fixed value, or the first of its states whose flags match the session
  function field(f, state, lang) {
    if (!f.states) return { label: t(f.label, lang), value: t(f.value, lang), tone: f.tone || "" };
    const st = f.states.find((x) => when(x.when, state, false)) || f.states[f.states.length - 1];
    return { label: t(f.label, lang), value: t(st.value, lang), tone: st.tone || "" };
  }
  function cards(sess) {
    const sc = sess.sc;
    const lang = sess.lang;
    const r = sc.requester || {};
    const a = sc.asset || { fields: [] };
    return {
      requester: { name: t(r.name, lang), team: t(r.team, lang), user: r.user || "", location: t(r.location, lang), device: r.device || "" },
      asset: { title: t(a.title, lang), fields: a.fields.map((f) => field(f, sess.state, lang)) },
      actions: (sc.actions || []).map((x) => ({ id: x.id, label: t(x.label, lang), enabled: when(x.when, sess.state, false) })),
    };
  }

  // an action on the ticket page does exactly what its command does in the console
  function act(sess, id) {
    const x = (sess.sc.actions || []).find((a) => a.id === id);
    if (!x || !when(x.when, sess.state, false)) return null;
    sess.gui += 1;
    const res = run(sess, x.cmd, { local: true });
    res.command = x.cmd;
    return res;
  }

  /* Closing the ticket: "resolved", "observations" (fixed, but the note, the code or the SLA need work) or "unresolved".
     opts: { code, minutes } (minutes since the ticket was assigned). Closing it unresolved counts against the next close. */
  function verdict(sess, note, opts) {
    const sc = sess.sc;
    const lang = sess.lang;
    const es = lang === "es";
    const o = opts || {};
    const limit = sla(sc);
    if (!sess.resolved) {
      sess.failedCloses += 1;
      const pending = stages(sess).filter((s) => !s.done).map((s) => t(s.label, lang));
      return { level: "unresolved", points: 0, stars: 0, codeOk: false, slaOk: true, pending: pending,
        reasons: pending.map((p) => (es ? "Sin hacer: " : "Not done: ") + p.charAt(0).toLowerCase() + p.slice(1)) };
    }
    const codeOk = (sc.codes || []).indexOf(o.code) !== -1;
    const minutes = Math.max(0, Number(o.minutes) || 0);
    const slaOk = minutes <= limit;
    const reasons = [];
    if (note) {
      note.missing.forEach((m) => reasons.push((es ? "A la nota le falta " : "The note is missing ") + m));
      if (note.words < 15) reasons.push(es ? "La nota es muy corta (menos de 15 palabras)" : "The note is very short (under 15 words)");
    }
    if (!codeOk) reasons.push((es ? "Código de resolución: mejor «" : "Resolution code: better “") + codeLabel((sc.codes || [])[0], lang) + (es ? "»" : "”"));
    if (!slaOk) reasons.push(es ? `Cerrado fuera del SLA (${Math.ceil(minutes)} de ${limit} min)` : `Closed outside the SLA (${Math.ceil(minutes)} of ${limit} min)`);
    // v0.7b: a desk can name things that were done badly on the way, even if the ticket is now fixed (sc.remarks: [{when, text}])
    const marks = (sc.remarks || []).filter((rm) => when(rm.when, sess.state, false));
    marks.forEach((rm) => reasons.push(t(rm.text, lang)));
    const n = sess.failedCloses;
    if (n) reasons.push(es ? (n === 1 ? "Se cerró una vez sin estar arreglado" : `Se cerró ${n} veces sin estar arreglado`)
      : (n === 1 ? "Closed once before it was fixed" : `Closed ${n} times before it was fixed`));
    let points = score(sess, note).points - (codeOk ? 0 : 10) - (slaOk ? 0 : 10) - 10 * sess.failedCloses - 10 * marks.length;
    points = Math.max(0, Math.min(100, points));
    return { level: reasons.length ? "observations" : "resolved", points: points, stars: points >= 90 ? 3 : points >= 70 ? 2 : points >= 40 ? 1 : 0,
      codeOk: codeOk, slaOk: slaOk, pending: [], reasons: reasons };
  }

  /* ---------- the shared world and the desktop (v0.3) */

  // the rule a command would match right now, without running it (the directory uses it to hand a command to an open ticket)
  function matches(sess, input) {
    const cmd = norm(input);
    if (!cmd || sess.sc.net) return null;
    return (sess.sc.commands || []).find((r) => r.match && new RegExp(r.match, "i").test(cmd) && when(r.when, sess.state, false) &&
      !(r.unless && when(r.unless, sess.state, false))) || null;
  }

  // what a ticket says about the directory and the inventory: [{kind, id, set, note}] for the session's current state
  function bound(sess) {
    return (sess.sc.bind || []).map((b) => {
      const st = b.states.find((x) => when(x.when, sess.state, false)) || b.states[b.states.length - 1];
      return { kind: b.kind, id: b.id, set: Object.assign({}, st.set || {}), note: t(st.note, sess.lang) };
    });
  }

  // the desktop of the user's machine ("Go to the desk"): apps with fields, actions and a page, and the event log
  function desktop(sess) {
    const d = sess.sc.desktop;
    if (!d) return null;
    const lang = sess.lang;
    const pick = (states) => states.find((x) => when(x.when, sess.state, false)) || states[states.length - 1];
    return {
      host: d.host || sess.sc.machine.host,
      // v0.27: a desktop can be another machine than the console's (the user's PC on a network ticket): its own signed-in user,
      // its own command prompt (desktop.local) and the things you can only do in person, at the desk (desktop.physical)
      user: ((dom) => (dom ? dom + "\\" : "") + (d.user || sess.sc.machine.user))(d.domain !== undefined ? d.domain : sess.sc.machine.domain),
      local: d.local ? { shell: d.local.shell || "cmd", prompt: d.local.prompt || "C:\\>" } : null,
      physical: (d.physical || []).map((x) => ({ id: x.id, label: t(x.label, lang), enabled: when(x.when, sess.state, false) })),
      // v0.28: the kind of device (a Windows PC, a phone, a Mac) and the ways in it offers (a phone has no desk you can sit at)
      device: d.device || "windows",
      modes: d.modes || ["remote", "desk"],
      names: { remote: d.remoteName ? t(d.remoteName, lang) : null, desk: d.deskName ? t(d.deskName, lang) : null },
      apps: d.apps.filter((a) => when(a.when, sess.state, false)).map((a) => {
        const page = a.page ? pick(a.page.states) : null;
        return {
          id: a.id, icon: a.icon || "▣", title: t(a.title, lang), look: a.look || null, kind: a.kind || null, work: Boolean(a.work), color: a.color || null,
          fields: (a.fields || []).map((f) => field(f, sess.state, lang)),
          actions: (a.actions || []).map((x) => ({ id: x.id, label: t(x.label, lang), enabled: when(x.when, sess.state, false), cmd: x.cmd })),
          page: page ? { url: a.page.url, title: t(page.title, lang), text: t(page.text, lang), tone: page.tone || "",
            screen: page.screen ? page.screen.map((x) => t(x, lang)) : null } : null,
        };
      }),
      log: (d.log || []).filter((e) => when(e.when, sess.state, false)).map((e) => ({ level: e.level, time: e.time, source: e.source, id: e.id, text: t(e.text, lang) })),
      logNote: t(d.logNote, lang),
      // v0.26: the tray's network icon and whether a remote session reaches the machine; both follow the state, the first
      // entry whose `when` matches wins, and with no entry the machine is online and reachable
      net: (() => { const n = first(d.net); return { state: n ? n.state || "ok" : "ok", text: n && n.text ? t(n.text, lang) : null, kind: d.netKind || "wired" }; })(),
      remote: (() => { const r = first(d.remote); return { ok: r ? r.ok !== false : true, text: r && r.text ? t(r.text, lang) : null }; })(),
    };
    function first(list) { return (list || []).find((x) => when(x.when, sess.state, false)) || null; }
  }
  // opening an app runs what you would type to see the same thing (ipconfig /all for the network settings...)
  function deskOpen(sess, appId) {
    const a = ((sess.sc.desktop || {}).apps || []).find((x) => x.id === appId);
    if (!a || !a.look) return null;
    const res = run(sess, a.look);
    res.command = a.look;
    return res;
  }
  function deskAct(sess, appId, actionId) {
    const a = ((sess.sc.desktop || {}).apps || []).find((x) => x.id === appId);
    const x = a && (a.actions || []).find((y) => y.id === actionId);
    if (!x || !when(x.when, sess.state, false)) return null;
    sess.gui += 1;
    const res = run(sess, x.cmd, { local: true });   // a click on the desktop never goes to a device CLI you left open
    res.command = x.cmd;
    return res;
  }
  // v0.27: what you do in person at the desk (look under it, move a cable); it runs the ticket's own rule for it
  function deskPhys(sess, id) {
    const x = ((sess.sc.desktop || {}).physical || []).find((y) => y.id === id);
    if (!x || !when(x.when, sess.state, false)) return null;
    const res = run(sess, x.run, { local: true });
    res.command = x.run;
    if (x.note) res.note = t(x.note, sess.lang);   // what you see yourself, in the page's language (the rule speaks as Facilities)
    return res;
  }
  // v0.27: the user's own command prompt on that desktop. A rule either answers by itself or runs a rule of the ticket
  // (`run`), so the state, the stages and the score move exactly as from the console. Unknown lines cost nothing.
  function deskRun(sess, input) {
    const L = (sess.sc.desktop || {}).local;
    const cmd = norm(input);
    const res = { lines: [], clear: false, ticket: false, resolvedNow: false };
    if (!L || !cmd) return res;
    if (/^(cls|clear)$/i.test(cmd)) { res.clear = true; return res; }
    const rule = (L.commands || []).find((r) => new RegExp(r.match, "i").test(cmd) && when(r.when, sess.state, false));
    if (!rule) {
      const word = cmd.split(/\s+/)[0];
      res.lines.push({ text: L.shell === "powershell"
        ? `${word} : The term '${word}' is not recognized as the name of a cmdlet, function, script file, or operable program.`
        : `'${word}' is not recognized as an internal or external command,\noperable program or batch file.`, kind: "err" });
      return res;
    }
    if (rule.run) { const r = run(sess, rule.run, { local: true }); r.command = rule.run; return r; }
    sess.history.push(cmd);
    lines(rule.out, sess.lang, sess.sc).forEach((x) => res.lines.push({ text: x, kind: rule.error ? "err" : "out" }));
    Object.assign(sess.state, rule.set || {});
    lines(rule.say, sess.lang, sess.sc).forEach((x) => res.lines.push({ text: x, kind: "say" }));
    if (!sess.resolved && goalMet(sess.sc, sess.state)) {
      sess.resolved = true; sess.resolvedAt = sess.history.length; res.resolvedNow = true;
      lines(sess.sc.resolved, sess.lang, sess.sc).forEach((x) => res.lines.push({ text: x, kind: "ok" }));
    }
    return res;
  }

  return { norm: norm, fold: fold, t: t, createSession: createSession, prompt: prompt, run: run, goalMet: goalMet, stages: stages,
           checkNote: checkNote, score: score, SLA: SLA, sla: sla, CODES: CODES, codeLabel: codeLabel, cards: cards, act: act, verdict: verdict,
           matches: matches, bound: bound, desktop: desktop, deskOpen: deskOpen, deskAct: deskAct, deskPhys: deskPhys, deskRun: deskRun, NET: NET, SHIP: SHIP, deriveShip: deriveShip };
});
