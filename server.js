// GABAO SHOP : serveur minimal.
// Rôle : garder en ligne les produits et les affiches (Appwrite Storage) pour que tous les appareils voient la même chose.
// Les commandes ne passent PAS par ce serveur : elles arrivent directement sur WhatsApp.
const express = require("express"), path = require("path"), zlib = require("zlib"), crypto = require("crypto");
const { Client, Storage, ID, Permission, Role, InputFile } = require("node-appwrite");

const E = process.env.APPWRITE_ENDPOINT || "https://fra.cloud.appwrite.io/v1";
const P = process.env.APPWRITE_PROJECT_ID || "6b24ed9f00316375d01f";
const K = process.env.APPWRITE_API_KEY;
const BK = process.env.APPWRITE_BUCKET_ID || "6b2306a600230c309597";
const PW = process.env.ADMIN_PASSWORD || "";
if (!K) { console.error("Variable APPWRITE_API_KEY manquante."); process.exit(1); }
if (PW.length < 6) console.warn("ADMIN_PASSWORD manquant ou trop court (6 caractères minimum) : la connexion admin est désactivée.");

const st = new Storage(new Client().setEndpoint(E).setProject(P).setKey(K));
const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(express.json({ limit: "28mb" }));

const wrap = f => (q, s) => f(q, s).catch(e => { console.error(e.message); s.status(500).json({ error: "Erreur serveur : " + e.message }); });
const hits = new Map();
const limit = n => (q, s, next) => {
  const k = q.ip + q.path, t = Date.now(), a = (hits.get(k) || []).filter(x => t - x < 6e4);
  a.push(t); hits.set(k, a);
  a.length > n ? s.status(429).json({ error: "Trop d'essais, réessayez dans une minute." }) : next();
};

// ---- Connexion admin : un simple mot de passe (variable ADMIN_PASSWORD), jeton valable 30 jours ----
const SECRET = crypto.createHash("sha256").update(K + "|" + PW).digest();
const sign = v => crypto.createHmac("sha256", SECRET).update(v).digest("base64url");
const same = (a, b) => crypto.timingSafeEqual(crypto.createHash("sha256").update(String(a)).digest(), crypto.createHash("sha256").update(String(b)).digest());
const makeToken = () => { const e = String(Date.now() + 30 * 864e5); return e + "." + sign(e); };
const tokenOk = t => { const [e, g] = String(t || "").split("."); return !!(PW.length >= 6 && e && g && Number(e) > Date.now() && same(g, sign(e))); };
const needAdmin = (q, s, next) => tokenOk(q.get("x-admin")) ? next() : s.status(403).json({ error: "Connexion administrateur requise." });

app.get("/healthz", (q, s) => s.send("ok"));

app.post("/api/login", limit(10), (q, s) => {
  if (PW.length < 6) return s.status(503).json({ error: "ADMIN_PASSWORD n'est pas défini sur Render (6 caractères minimum)." });
  if (!same((q.body || {}).password || "", PW)) return s.status(401).json({ error: "Mot de passe incorrect." });
  s.json({ token: makeToken() });
});

// ---- Contenu du site : produits, affiches, réglages (un seul fichier JSON) ----
let SITE = null;
const pack = buf => ({ buf, gz: zlib.gzipSync(buf), etag: '"' + crypto.createHash("md5").update(buf).digest("hex") + '"' });

app.get("/api/site", wrap(async (q, s) => {
  if (!SITE) {
    try { SITE = pack(Buffer.from(await st.getFileDownload(BK, "site-json"))); }
    catch (e) { if (e.code === 404) return s.json({}); throw e; }
  }
  s.set({ "Cache-Control": "no-cache", ETag: SITE.etag, "Content-Type": "application/json; charset=utf-8", Vary: "Accept-Encoding" });
  if (q.get("if-none-match") === SITE.etag) return s.status(304).end();
  if (/gzip/.test(q.get("accept-encoding") || "")) { s.set("Content-Encoding", "gzip"); return s.send(SITE.gz); }
  s.send(SITE.buf);
}));

app.put("/api/site", needAdmin, wrap(async (q, s) => {
  const b = q.body;
  if (!b || !Array.isArray(b.products) || !Array.isArray(b.ads)) return s.status(400).json({ error: "Données invalides, rien n'a été enregistré." });
  const buf = Buffer.from(JSON.stringify(b)), old = SITE && SITE.buf;
  await st.deleteFile(BK, "site-json").catch(() => {});
  try { await st.createFile(BK, "site-json", InputFile.fromBuffer(buf, "site.json")); }
  catch (e) {
    if (old) await st.createFile(BK, "site-json", InputFile.fromBuffer(old, "site.json")).catch(() => {});
    throw e;
  }
  SITE = pack(buf);
  s.json({ ok: true });
}));

// ---- Photos et vidéos envoyées depuis l'espace admin ----
app.post("/api/upload", needAdmin, express.raw({ type: () => true, limit: "30mb" }), wrap(async (q, s) => {
  if (!q.body || !q.body.length) return s.status(400).json({ error: "Fichier vide." });
  const n = String(q.query.n || "fichier").replace(/[^\w.-]/g, "_").slice(0, 80), id = ID.unique();
  await st.createFile(BK, id, InputFile.fromBuffer(q.body, n));
  s.json({ url: `${E}/storage/buckets/${BK}/files/${id}/view?project=${P}` });
}));

app.get("/", (q, s) => s.sendFile(path.join(__dirname, "index.html"), { headers: { "Cache-Control": "no-cache" } }));
app.use((q, s) => s.status(404).send("Page introuvable"));
app.use((e, q, s, next) => s.status(400).json({ error: "Requête invalide." }));

// ---- Prépare le dossier de stockage au démarrage (création / droits de lecture publics) ----
async function prepareBucket() {
  const ext = ["jpg", "jpeg", "png", "gif", "webp", "mp4", "webm", "json"];
  let b;
  try { b = await st.getBucket(BK); }
  catch (e) {
    if (e.code !== 404) throw e;
    await st.createBucket(BK, "medias", [Permission.read(Role.any())], false, true, 30000000, ext);
    return;
  }
  const have = b.allowedFileExtensions || [], perms = b.$permissions || [];
  const needExt = have.length > 0 && ext.some(x => !have.includes(x)), needPerm = !perms.some(p => p.includes("any"));
  if (needExt || needPerm || b.maximumFileSize < 30000000)
    await st.updateBucket(BK, b.name, needPerm ? [...perms, Permission.read(Role.any())] : perms, b.fileSecurity, b.enabled,
      Math.max(b.maximumFileSize, 30000000), have.length ? [...new Set([...have, ...ext])] : have, b.compression, b.encryption, b.antivirus);
}

app.listen(process.env.PORT || 3000, () => {
  console.log("GABAO SHOP en ligne");
  prepareBucket().catch(e => console.warn("Stockage Appwrite :", e.message));
});
