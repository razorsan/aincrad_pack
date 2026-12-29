// Gera a versão Lite do pack em lite/ (packwiz próprio) a partir da pasta de mods da instância do Prism.
//
//   node tools/build_lite.mjs "<pasta mods da instância>"
//
// Tira só o que é visual/som do cliente ou gera o mundo (o servidor, que é quem hospeda, gera as estruturas).
// Tudo que registra blocos, itens, entidades ou rede fica, senão o cliente Lite não entra no mundo.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, "$1")), "..");
const LITE = path.join(ROOT, "lite");
const INST = process.argv[2];
if (!INST || !fs.existsSync(INST)) throw new Error("passe a pasta mods da instância");

// Mods fora da Lite (padrão do nome do jar).
export const REMOVE = new RegExp("^(" + [
  // som e partículas
  "AmbientSounds", "sound-physics", "Presence Footsteps", "visuality", "fallingleaves", "Loot Beams",
  // shaders e minimapa
  "oculus", "journeymap",
  // tooltips e firulas de interface
  "LegendaryTooltips", "ItemBorders", "EquipmentCompare", "Prism-", "Iceberg", "TravelersTitles",
  "enhancedequipmentdisplay", "fps-shower", "ItemPhysicLite", "CreativeCore",
  // geração de mundo só por datapack (o host gera; o cliente recebe os biomas pelo servidor)
  "Terralith", "tectonic", "lithostitched", "Structory", "Nullscape", "Incendium",
  // lixo
  "mods\\.rar",
].join("|") + ")");

const RAW = "https://raw.githubusercontent.com/razorsan/aincrad_pack/main/";
const hash = (file, alg) => crypto.createHash(alg).update(fs.readFileSync(file)).digest("hex");
const q = (s) => JSON.stringify(s);

// metafiles do pack principal, por nome do jar
const mainMods = path.join(ROOT, "mods");
const metaByFile = {};
for (const f of fs.readdirSync(mainMods)) {
  if (!f.endsWith(".pw.toml")) continue;
  const t = fs.readFileSync(path.join(mainMods, f), "utf8");
  const m = t.match(/^filename = "(.*)"$/m);
  if (m) metaByFile[m[1]] = f;
}

const jars = fs.readdirSync(INST).filter((f) => f.endsWith(".jar") && !REMOVE.test(f)).sort();
fs.rmSync(path.join(LITE, "mods"), { recursive: true, force: true });
fs.mkdirSync(path.join(LITE, "mods"), { recursive: true });

const slug = (f) => f.replace(/\.jar$/, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase();
const pending = [];
for (const jar of jars) {
  const inst = path.join(INST, jar);
  if (metaByFile[jar]) {
    fs.copyFileSync(path.join(mainMods, metaByFile[jar]), path.join(LITE, "mods", metaByFile[jar]));
    continue;
  }
  const main = path.join(mainMods, jar);
  if (fs.existsSync(main) && hash(main, "sha256") === hash(inst, "sha256")) {
    fs.writeFileSync(path.join(LITE, "mods", slug(jar) + ".pw.toml"),
      `name = ${q(jar.replace(/\.jar$/, ""))}\nfilename = ${q(jar)}\nside = "both"\n\n[download]\n` +
      `url = ${q(RAW + "mods/" + encodeURIComponent(jar))}\nhash-format = "sha256"\nhash = ${q(hash(inst, "sha256"))}\n`);
    continue;
  }
  pending.push(jar);
}

// O resto: procura no Modrinth pelo sha1; o que não estiver lá vai como jar dentro de lite/mods.
const bySha1 = Object.fromEntries(pending.map((j) => [hash(path.join(INST, j), "sha1"), j]));
let found = {};
if (pending.length) {
  const r = await fetch("https://api.modrinth.com/v2/version_files", {
    method: "POST", headers: { "Content-Type": "application/json", "User-Agent": "aincrad_pack-lite" },
    body: JSON.stringify({ hashes: Object.keys(bySha1), algorithm: "sha1" }),
  });
  found = await r.json();
}
for (const [sha1, jar] of Object.entries(bySha1)) {
  const v = found[sha1];
  const file = v && v.files.find((f) => f.hashes.sha1 === sha1);
  if (file) {
    fs.writeFileSync(path.join(LITE, "mods", slug(jar) + ".pw.toml"),
      `name = ${q(jar.replace(/\.jar$/, ""))}\nfilename = ${q(jar)}\nside = "both"\n\n[download]\n` +
      `url = ${q(file.url)}\nhash-format = "sha512"\nhash = ${q(file.hashes.sha512)}\n\n` +
      `[update]\n[update.modrinth]\nmod-id = ${q(v.project_id)}\nversion = ${q(v.id)}\n`);
  } else {
    fs.copyFileSync(path.join(INST, jar), path.join(LITE, "mods", jar));
    console.log("jar no repositório:", jar);
  }
}

// configs: as do pack principal
fs.rmSync(path.join(LITE, "config"), { recursive: true, force: true });
fs.cpSync(path.join(ROOT, "config"), path.join(LITE, "config"), { recursive: true });

// index.toml + pack.toml da Lite
const PRESERVE = /^(options\.txt$|config\/(.*-client\.(toml|json5?)|embeddium-options\.json|jei\/|jade\/|mcui\/|dynamic_fps\.json|entityculling\.json|immediatelyfast\.json))/;
const files = [];
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else files.push(path.relative(LITE, p).replace(/\\/g, "/"));
  }
})(LITE);
const idx = ['hash-format = "sha256"', ""];
for (const rel of files.filter((f) => !/^(index|pack)\.toml$|^README/.test(f)).sort()) {
  idx.push("[[files]]", `file = ${q(rel)}`, `hash = "${hash(path.join(LITE, rel), "sha256")}"`);
  if (rel.endsWith(".pw.toml")) idx.push("metafile = true");
  if (PRESERVE.test(rel)) idx.push("preserve = true");
  idx.push("");
}
fs.writeFileSync(path.join(LITE, "index.toml"), idx.join("\n"));
const main = fs.readFileSync(path.join(ROOT, "pack.toml"), "utf8");
const version = main.match(/^version = "(.*)"$/m)[1];
const forge = main.match(/^forge = "(.*)"$/m)[1];
fs.writeFileSync(path.join(LITE, "pack.toml"),
  `name = "Grimal Lite"\nauthor = "raffasanttos"\nversion = ${q(version + "-lite")}\npack-format = "packwiz:1.1.0"\n\n` +
  `[index]\nfile = "index.toml"\nhash-format = "sha256"\nhash = "${hash(path.join(LITE, "index.toml"), "sha256")}"\n\n` +
  `[versions]\nforge = ${q(forge)}\nminecraft = "1.20.1"\n`);
console.log(`Lite: ${jars.length} mods (${fs.readdirSync(INST).filter((f) => f.endsWith(".jar")).length} na instância)`);
