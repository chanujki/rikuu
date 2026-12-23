import fs from "fs";
import path from "path";
import { execFileSync } from "child_process";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");

const manifestPath = path.join(ROOT, "android", "app", "src", "main", "AndroidManifest.xml");
if (fs.existsSync(manifestPath)) {
  let xml = fs.readFileSync(manifestPath, "utf8");
  const permissions = [
    "android.permission.INTERNET",
    "android.permission.ACCESS_NETWORK_STATE",
    "android.permission.CAMERA",
    "android.permission.RECORD_AUDIO",
    "android.permission.MODIFY_AUDIO_SETTINGS"
  ];
  const missing = permissions.filter(p => !xml.includes(p));
  if (missing.length) {
    const snippet = missing.map(p => `    <uses-permission android:name="${p}" />`).join("\n");
    xml = xml.replace(/<application\b/, `${snippet}\n\n    <application`);
  }
  fs.writeFileSync(manifestPath, xml, "utf8");
  console.log("Updated AndroidManifest.xml with UCABOOK permissions.");
}

// Update strings.xml app_name safely
const stringsPath = path.join(ROOT, "android", "app", "src", "main", "res", "values", "strings.xml");
if (fs.existsSync(stringsPath)) {
  let sxml = fs.readFileSync(stringsPath, "utf8");
  sxml = sxml.replace(/<string name="app_name">.*?<\/string>/, '<string name="app_name">UCABOOK</string>');
  sxml = sxml.replace(/<string name="title_activity_main">.*?<\/string>/, '<string name="title_activity_main">UCABOOK</string>');
  fs.writeFileSync(stringsPath, sxml, "utf8");
  console.log("Updated strings.xml app name to UCABOOK.");
}

// Generate Android launcher icons from public/icons/icon-512.png using ImageMagick if available
const logoSrc = path.join(ROOT, "public", "icons", "icon-512.png");
const resDir = path.join(ROOT, "android", "app", "src", "main", "res");
const iconSpecs = [
  { dir: "mipmap-mdpi", size: 48 },
  { dir: "mipmap-hdpi", size: 72 },
  { dir: "mipmap-xhdpi", size: 96 },
  { dir: "mipmap-xxhdpi", size: 144 },
  { dir: "mipmap-xxxhdpi", size: 192 }
];

if (fs.existsSync(logoSrc) && fs.existsSync(resDir)) {
  for (const spec of iconSpecs) {
    const outDir = path.join(resDir, spec.dir);
    if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
    const squareOut = path.join(outDir, "ic_launcher.png");
    const roundOut = path.join(outDir, "ic_launcher_round.png");
    const fgOut = path.join(outDir, "ic_launcher_foreground.png");
    try {
      execFileSync("convert", [logoSrc, "-resize", `${spec.size}x${spec.size}`, squareOut]);
      execFileSync("convert", [logoSrc, "-resize", `${spec.size}x${spec.size}`, roundOut]);
      execFileSync("convert", [
        "-size", `${spec.size * 2}x${spec.size * 2}`,
        "xc:#0b2a5b",
        "(", logoSrc, "-resize", `${Math.round(spec.size * 1.45)}x${Math.round(spec.size * 1.45)}`, ")",
        "-gravity", "center",
        "-composite",
        fgOut
      ]);
    } catch {
      // Fallback: copy PNG directly if ImageMagick isn't installed
      fs.copyFileSync(logoSrc, squareOut);
      fs.copyFileSync(logoSrc, roundOut);
      fs.copyFileSync(logoSrc, fgOut);
    }
  }
  console.log("Generated Android launcher icons.");
}

// Update adaptive icon background color to UCABOOK navy
const icBgPath = path.join(resDir, "values", "ic_launcher_background.xml");
if (fs.existsSync(icBgPath)) {
  fs.writeFileSync(
    icBgPath,
    `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#0b2a5b</color>\n</resources>\n`,
    "utf8"
  );
  console.log("Updated adaptive icon background to #0b2a5b.");
}
