// Igual ao refresh.py, em node: regenera index.toml, atualiza os hashes dos jars próprios na Lite e o hash dos pack.toml.
//   node tools/refresh.mjs [nova versão]
import fs from "node:fs"; import path from "node:path"; import crypto from "node:crypto";
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, "$1")), "..");
const sha = p => crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex");
const IGNORE = /^(\.git\/|lite\/|\.gitignore$|\.gitattributes$|\.packwizignore$|tools\/|index\.toml$|pack\.toml$|README\.md$|MELHORIAS\.md$|.*\.bat$|.*\.ps1$)/;
const PRESERVE = /^config\/(.*-client\.(toml|json5?)|embeddium-options\.json|jei\/|jade\/|mcui\/|dynamic_fps\.json|entityculling\.json|immediatelyfast\.json|journeymap\/)/;
function walk(r = "") { const o = []; for (const n of fs.readdirSync(path.join(ROOT, r))) { if (n === ".git") continue; const rel = r ? r + "/" + n : n; if (fs.statSync(path.join(ROOT, rel)).isDirectory()) o.push(...walk(rel)); else o.push(rel); } return o; }
// Lite: metafiles que baixam um jar deste repositório
for (const n of fs.readdirSync(path.join(ROOT, "lite/mods")).filter(n => n.endsWith(".pw.toml"))) {
  const f = path.join(ROOT, "lite/mods", n); const t = fs.readFileSync(f, "utf8");
  const m = t.match(/url = "https:\/\/raw\.githubusercontent\.com\/razorsan\/aincrad_pack\/main\/(mods\/[^"]+)"/);
  if (!m) continue; const jar = path.join(ROOT, decodeURIComponent(m[1]));
  if (fs.existsSync(jar)) fs.writeFileSync(f, t.replace(/hash = "[0-9a-f]+"/, `hash = "${sha(jar)}"`));
  else console.warn("Lite aponta para jar ausente:", m[1]);
}
const files = walk().filter(r => !IGNORE.test(r)).sort((a, b) => a < b ? -1 : a > b ? 1 : 0);
const q = s => '"' + s.replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"';
const out = ['hash-format = "sha256"', ""];
for (const r of files) { out.push("[[files]]", `file = ${q(r)}`, `hash = "${sha(path.join(ROOT, r))}"`); if (r.endsWith(".pw.toml")) out.push("metafile = true"); if (PRESERVE.test(r)) out.push("preserve = true"); out.push(""); }
fs.writeFileSync(path.join(ROOT, "index.toml"), out.join("\n"));
const li = path.join(ROOT, "lite/index.toml");
fs.writeFileSync(li, fs.readFileSync(li, "utf8").replace(/(file = "([^"]+)"\nhash = ")[0-9a-f]+"/g, (m, a, file) => { const p = path.join(ROOT, "lite", file); return fs.existsSync(p) ? a + sha(p) + '"' : m; }));
const version = process.argv[2];
for (const [pk, idx] of [["pack.toml", "index.toml"], ["lite/pack.toml", "lite/index.toml"]]) {
  let p = fs.readFileSync(path.join(ROOT, pk), "utf8");
  if (version && pk === "pack.toml") p = p.replace(/version = "[^"]*"/, `version = "${version}"`);
  p = p.replace(/(\[index\][^\[]*?hash = )"[0-9a-f]*"/s, (m, a) => a + `"${sha(path.join(ROOT, idx))}"`);
  fs.writeFileSync(path.join(ROOT, pk), p);
}
console.log(`index.toml: ${files.length} arquivos`);
