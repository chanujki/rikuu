import express from "express";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = "0.0.0.0";

app.get("/env-config.js", (_req, res) => {
  const config = {
    apiKey: process.env.FIREBASE_API_KEY || "AIzaSyC1kOrTSnHz9m1YzmfE4Zu1KFwGCyQ5kRg",
    authDomain: process.env.FIREBASE_AUTH_DOMAIN || "rikuu-9fc12.firebaseapp.com",
    databaseURL: process.env.FIREBASE_DATABASE_URL || "https://rikuu-9fc12-default-rtdb.firebaseio.com",
    projectId: process.env.FIREBASE_PROJECT_ID || "rikuu-9fc12",
    storageBucket: process.env.FIREBASE_STORAGE_BUCKET || "rikuu-9fc12.firebasestorage.app",
    messagingSenderId: process.env.FIREBASE_MESSAGING_SENDER_ID || "501319584733",
    appId: process.env.FIREBASE_APP_ID || "1:501319584733:web:a15d1dcb53f19a66e50434"
  };
  res.type("application/javascript");
  res.setHeader("Cache-Control", "no-store");
  res.send(`window.__FIREBASE_CONFIG__ = ${JSON.stringify(config)};`);
});

app.use(express.static(path.join(__dirname, "public"), {
  maxAge: "7d"
}));

app.use(express.static(__dirname, {
  extensions: ["html"]
}));

app.get("*", (req, res, next) => {
  if (path.extname(req.path)) {
    return res.status(404).end();
  }
  res.sendFile(path.join(__dirname, "index.html"));
});

app.listen(PORT, HOST, () => {
  console.log(`UCABOOK server listening on http://${HOST}:${PORT}`);
});
