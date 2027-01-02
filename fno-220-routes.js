"use strict";

const fs = require("node:fs");
const path = require("node:path");

// Keep the downloadable form as the single source. Serve its script separately
// and dispatch only known UI actions under the site's existing Helmet policy.
function loadForm() {
  let source = fs.readFileSync(path.join(__dirname, "fno-220-2026-base-036.html"), "utf8");
  const patch = JSON.parse(fs.readFileSync(path.join(__dirname, "fno-220-v037-patch.json"), "utf8"));
  for (const [before, after] of patch) {
    if (!before || source.indexOf(before) < 0 || source.indexOf(before) !== source.lastIndexOf(before)) throw new Error("FNO patch source mismatch");
    source = source.replace(before, () => after);
  }
  const start = source.indexOf("<script>");
  const end = source.lastIndexOf("</script>");
  if (start < 0 || end <= start) throw new Error("Missing FNO 220 form script");
  const adapt = text => text.replaceAll(' onclick="', ' data-fno-action="');
  const html = adapt(source.slice(0, start))
    .replace("script-src 'unsafe-inline'", "script-src 'self'")
    + '<script src="/fno-220.js" defer></script>' + source.slice(end + 9);
  const script = adapt(source.slice(start + 8, end)) + "\n;" + attachActions.toString() + "\nattachActions();";
  return { html, script };
}

function attachActions() {
  const actions = new Map([
    ["document.getElementById('loadFile').click()", () => document.getElementById("loadFile").click()],
    ["save()", save], ["openPanel()", openPanel], ["print()", () => window.print()],
    ["resetAll()", resetAll], ["$('panel').close()", () => document.getElementById("panel").close()],
    ["findRows()", findRows], ["more()", more], ["audit()", audit], ["generate09(true)", () => generate09(true)], ["add09()", add09]
  ]);
  for (const mode of ["auto", "all", "none"]) actions.set("pick('" + mode + "')", () => pick(mode));
  for (const mode of ["full", "apps", "pdf"]) actions.set("compose('" + mode + "')", () => compose(mode));
  document.addEventListener("click", event => {
    const button = event.target.closest("button[data-fno-action]");
    if (!button) return;
    const key = button.dataset.fnoAction;
    if (actions.has(key)) return actions.get(key)();
    const tabMatch = /^show\(([1-5])\)$/.exec(key);
    if (tabMatch) return show(Number(tabMatch[1]));
    const buyMatch = /^goBuy\((\d+)\)$/.exec(key);
    if (buyMatch) return goBuy(Number(buyMatch[1]));
    const feeMatch = /^addFee\('([0-9]+)'\)$/.exec(key);
    if (feeMatch) return addFee(feeMatch[1]);
    const rowMatch = /^go\((\d+),(\d+)\)$/.exec(key);
    if (rowMatch) go(Number(rowMatch[1]), Number(rowMatch[2]));
  });
}

module.exports = function mountFno220(app) {
  let form;
  app.get(["/fno-220-2026-print.html", "/fno-220", "/fno-220.js"], (req, res) => {
    form ||= loadForm();
    res.set("Cache-Control", "no-cache");
    if (req.path === "/fno-220.js") return res.type("application/javascript").send(form.script);
    res.type("html").send(form.html);
  });
};
