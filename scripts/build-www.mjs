import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");
const WWW = path.join(ROOT, "www");

function copyRecursive(src, dest) {
  if (!fs.existsSync(src)) return;
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const entry of fs.readdirSync(src)) {
      copyRecursive(path.join(src, entry), path.join(dest, entry));
    }
  } else {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  }
}

fs.rmSync(WWW, { recursive: true, force: true });
fs.mkdirSync(WWW, { recursive: true });

for (const file of ["index.html", "styles.css", "app.js", "manifest.json", "service-worker.js"]) {
  const src = path.join(ROOT, file);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, path.join(WWW, file));
  }
}

// Mirror Express static mount: public/* -> www/*
copyRecursive(path.join(ROOT, "public"), WWW);

// Mirror src/assets/* -> www/src/assets/*
copyRecursive(path.join(ROOT, "src", "assets"), path.join(WWW, "src", "assets"));

// Generate env-config.js for native APK (uses GitHub Secrets if provided, falls back to project config)
const fbConfig = {
  apiKey: process.env.FIREBASE_API_KEY || "AIzaSyC1kOrTSnHz9m1YzmfE4Zu1KFwGCyQ5kRg",
  authDomain: process.env.FIREBASE_AUTH_DOMAIN || "rikuu-9fc12.firebaseapp.com",
  databaseURL: process.env.FIREBASE_DATABASE_URL || "https://rikuu-9fc12-default-rtdb.firebaseio.com",
  projectId: process.env.FIREBASE_PROJECT_ID || "rikuu-9fc12",
  storageBucket: process.env.FIREBASE_STORAGE_BUCKET || "rikuu-9fc12.firebasestorage.app",
  messagingSenderId: process.env.FIREBASE_MESSAGING_SENDER_ID || "501319584733",
  appId: process.env.FIREBASE_APP_ID || "1:501319584733:web:a15d1dcb53f19a66e50434"
};

fs.writeFileSync(
  path.join(WWW, "env-config.js"),
  `window.__FIREBASE_CONFIG__ = ${JSON.stringify(fbConfig)};\n`,
  "utf8"
);

console.log("UCABOOK www/ bundle created successfully at", WWW);
