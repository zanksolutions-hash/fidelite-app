// Icônes de l'appli (PWA, iPhone, onglet) depuis public/icons/icon.svg, rendues par Chrome sans fenêtre.
// `node scripts/icones.mjs` (Chrome installé à l'emplacement habituel de Windows, ou variable CHROME).
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const chrome = process.env.CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const svg = readFileSync("public/icons/icon.svg", "utf8");
const dir = mkdtempSync(join(tmpdir(), "icones-"));

function render(out, size, scale = 1) {
  const html = `<!doctype html><style>html,body{margin:0;background:#14213d}div{width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center}svg{width:${size * scale}px;height:${size * scale}px}</style><div>${svg}</div>`;
  const page = join(dir, "i.html");
  writeFileSync(page, html);
  execFileSync(chrome, ["--headless=new", "--disable-gpu", "--hide-scrollbars", `--window-size=${size},${size}`, `--screenshot=${resolve(out)}`, pathToFileURL(page).href], { stdio: "ignore" });
}

render("public/icons/icon-192.png", 192);
render("public/icons/icon-512.png", 512);
render("public/icons/maskable-512.png", 512, 0.8);
render("public/icons/apple-touch-icon.png", 180);
render(join(dir, "favicon.png"), 64);
console.log("Icônes écrites dans public/icons/ ; favicon :", join(dir, "favicon.png"));
