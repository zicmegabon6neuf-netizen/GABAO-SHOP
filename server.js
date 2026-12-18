const express = require("express"), path = require("path"), zlib = require("zlib"), crypto = require("crypto");
const { Client, Account, Users, Databases, Storage, Query, ID, Permission, Role, InputFile } = require("node-appwrite");
const E = process.env.APPWRITE_ENDPOINT || "https://fra.cloud.appwrite.io/v1", P = process.env.APPWRITE_PROJECT_ID || "6b24ed9f00316375d01f", K = process.env.APPWRITE_API_KEY;
const DB = process.env.APPWRITE_DATABASE_ID || "6b23035e001b5fb2dce3", BK = process.env.APPWRITE_BUCKET_ID || "6b2306a600230c309597";
const CO = process.env.APPWRITE_ORDERS_ID || "6b2303f800243b2b2ad2", CP = process.env.APPWRITE_PROFILES_ID || "6b2303cb002e10c122b2";
const CODE = process.env.ORDERS_CODE || "", PUB = (process.env.PUBLIC_URL || "").replace(/\/+$/, "");
if (!K) { console.error("Variable APPWRITE_API_KEY manquante."); process.exit(1); }
const admin = () => new Client().setEndpoint(E).setProject(P).setKey(K);
const guest = () => new Client().setEndpoint(E).setProject(P);
const users = new Users(admin()), db = new Databases(admin()), st = new Storage(admin());
const app = express();
app.set("trust proxy", 1);
app.use(express.json({ limit: "28mb" }));
const wrap = f => (q, s) => f(q, s).catch(e => { console.error(e.message); s.status(e.code >= 400 && e.code < 600 ? e.code : 500).json({ error: e.message }); });
const hits = new Map();
const limit = n => (q, s, next) => { const k = q.ip + q.baseUrl + q.path, t = Date.now(), a = (hits.get(k) || []).filter(x => t - x < 6e4); a.push(t); hits.set(k, a); a.length > n ? s.status(429).json({ error: "Trop de requêtes, réessayez dans une minute." }) : next(); };
const isAdm = u => (u.labels || []).includes("admin");
async function who(q) { const s = q.get("x-session"); if (!s) return null; try { const c = guest().setSession(s); return { u: await new Account(c).get(), c }; } catch { return null; } }
async function needAdmin(q, s) { const w = await who(q); if (!w || !isAdm(w.u)) { s.status(403).json({ error: "Accès administrateur requis." }); return null; } return w; }
const prof = async id => { try { return await db.getDocument(DB, CP, id); } catch { return null; } };
async function touch(u) { const d = { last_seen: new Date().toISOString() }; try { await db.updateDocument(DB, CP, u.$id, d); } catch { try { await db.createDocument(DB, CP, u.$id, { approved: false, ...d }); } catch {} } }
const all = async f => { let o = [], off = 0, r; do { r = await f(off); o.push(...r); off += 100; } while (r.length === 100); return o; };

async function diagnose() {
  const r = {}, t = async (k, f) => { try { r[k] = await f(); } catch (e) { r[k] = "ERREUR: " + e.message; } };
  const cols = c => (c.attributes || c.columns || []).map(a => `${a.key} | ${a.type} | taille ${a.size || "-"} | ${a.required ? "obligatoire" : "facultatif"} | ${a.status}`);
  await t("1_base", async () => (await db.get(DB)).name);
  await t("2_table_commandes", async () => cols(await db.getCollection(DB, CO)));
  await t("3_table_clients", async () => cols(await db.getCollection(DB, CP)));
  await t("4_bucket", async () => { const b = await st.getBucket(BK); return { extensions: b.allowedFileExtensions, taille_max: b.maximumFileSize, permissions: b.$permissions }; });
  await t("5_test_ecriture_commande", async () => { await db.createDocument(DB, CO, "diagtest", { data: "{}" }); await db.deleteDocument(DB, CO, "diagtest"); return "OK"; });
  await t("6_admins", async () => (await users.list([Query.limit(100)])).users.filter(isAdm).length + " compte(s) admin");
  await t("7_site_publie", async () => "oui, " + Buffer.from(await st.getFileDownload(BK, "site-json")).length + " octets");
  r["8_code_commandes_defini"] = !!CODE; r["9_public_url"] = PUB || "VIDE";
  return r;
}
app.get("/api/diag", limit(10), wrap(async (q, s) => {
  if (!CODE || q.query.code !== CODE) return s.status(403).json({ error: "Ajoutez ?code=VOTRE_ORDERS_CODE à l'adresse." });
  s.json(await diagnose());
}));

async function heal() {
  try {
    const c = await db.getCollection(DB, CO), a = (c.attributes || c.columns || []).find(x => x.key === "data");
    if (!a) await db.createStringAttribute(DB, CO, "data", 50000, true);
    else if (a.size && a.size < 50000) await db.updateStringAttribute(DB, CO, "data", true, undefined, 50000);
  } catch (e) { console.warn("heal commandes:", e.message); }
  try {
    const b = await st.getBucket(BK), ext = b.allowedFileExtensions || [], perms = b.$permissions || [];
    if ((ext.length && !ext.includes("json")) || b.maximumFileSize < 30000000 || !perms.some(p => p.includes("any")))
      await st.updateBucket(BK, b.name, [...new Set([...perms, Permission.read(Role.any())])], b.fileSecurity, b.enabled,
        Math.max(b.maximumFileSize, 30000000), ext.length ? [...new Set([...ext, "json", "mp4", "webm", "jpg", "jpeg", "png", "gif"])] : ext,
        b.compression, b.encryption, b.antivirus);
  } catch (e) { console.warn("heal bucket:", e.message); }
}

app.get("/healthz", (q, s) => s.send("ok"));


app.get("/api/track", limit(30), wrap(async (q, s) => {
  let id = OID(String(q.query.q || "").trim().toUpperCase());
  if (id.startsWith("GAB-")) id = "GS-" + id.slice(4);
  if (!id) return s.status(400).json({ error: "Numéro manquant" });
  const d = await db.getDocument(DB, CO, id), o = JSON.parse(d.data);
  s.json({ id: d.$id, status: o.status, tracking: o.tracking || "" });
}));

app.post("/api/auth/signup", limit(40), wrap(async (q, s) => {
  const { email, password } = q.body || {};
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email || "") || String(password || "").length < 8) return s.status(400).json({ error: "E-mail ou mot de passe invalide (8 caractères minimum)." });
  const u = await users.create(ID.unique(), email, undefined, password, email.split("@")[0]);
  await db.createDocument(DB, CP, u.$id, { approved: false, last_seen: new Date().toISOString() });
  const se = await new Account(admin()).createEmailPasswordSession(email, password);
  const a = new Account(guest().setSession(se.secret));
  await a.createVerification(PUB + "/");
  await a.deleteSession("current").catch(() => {});
  s.json({ ok: true });
}));
app.post("/api/auth/login", limit(60), wrap(async (q, s) => {
  const { email, password } = q.body || {};
  const se = await new Account(admin()).createEmailPasswordSession(email, password);
  const u = await users.get(se.userId);
  if (!u.emailVerification && !isAdm(u)) return s.status(403).json({ error: "Email not confirmed", secret: se.secret });
  s.json({ secret: se.secret });
}));
app.post("/api/auth/resend", limit(5), wrap(async (q, s) => {
  const w = await who(q); if (!w) return s.status(401).json({ error: "Session invalide" });
  await new Account(w.c).createVerification(PUB + "/"); s.json({ ok: true });
}));
app.post("/api/auth/verify", limit(20), wrap(async (q, s) => { await new Account(guest()).updateVerification(q.body.userId, q.body.secret); s.json({ ok: true }); }));
app.post("/api/auth/logout", wrap(async (q, s) => { const w = await who(q); if (w) await new Account(w.c).deleteSession("current").catch(() => {}); s.json({ ok: true }); }));
app.get("/api/me", wrap(async (q, s) => {
  const w = await who(q); if (!w) return s.status(401).json({ error: "Non connecté" });
  const p = await prof(w.u.$id);
  s.json({ id: w.u.$id, email: w.u.email, name: w.u.name, verified: w.u.emailVerification, approved: !!(p && p.approved) || isAdm(w.u), admin: isAdm(w.u) });
}));


const STATUTS = ["Commande reçue", "Paiement à vérifier", "Paiement confirmé", "Colis en préparation", "Colis expédié", "En cours de livraison", "Livré", "Annulée"];
const PAIEMENTS = ["Airtel Money", "Moov Money", "Paiement à la livraison"];
const OID = v => String(v || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 36);
const clean = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);
const maintenant = () => new Date().toLocaleString("fr-FR", { timeZone: "Africa/Libreville" });
function cleanOrder(o) {
  if (!o || typeof o !== "object") return null;
  const id = OID(o.id) || ID.unique();
  const items = (Array.isArray(o.items) ? o.items : []).slice(0, 60).map(i => ({
    name: clean(i && i.name, 200), qty: Math.min(999, Math.max(1, parseInt(i && i.qty) || 1)), unit: Math.max(0, Number(i && i.unit) || 0)
  })).filter(i => i.name);
  const name = clean(o.name, 120), phone = clean(o.phone, 40), address = clean(o.address, 300);
  if (!name || !phone || !address || !items.length) return null;
  return {
    id, date: maintenant(), name, phone, address,
    method: PAIEMENTS.includes(o.method) ? o.method : clean(o.method, 40),
    items, total: Math.max(0, Number(o.total) || 0),
    status: "Commande reçue", tracking: "", email: clean(o.email, 120), archived: false
  };
}
const par = async (list, f) => { for (let i = 0; i < list.length; i += 10) await Promise.all(list.slice(i, i + 10).map(f)); };
const ignore404 = e => { if (e.code !== 404) throw e; };

app.use("/api/rpc", limit(240));
app.post("/api/rpc/:fn", wrap(async (q, s) => {
  const fn = q.params.fn, b = q.body || {};
  if (fn === "gs_envoyer") {
    const o = cleanOrder(b.p);
    if (!o) return s.status(400).json({ error: "Commande invalide : nom, téléphone, adresse et articles obligatoires." });
    const data = JSON.stringify(o); if (data.length > 45000) return s.status(413).json({ error: "Commande trop volumineuse" });
    try { await db.createDocument(DB, CO, o.id, { data }); } catch (e) { if (e.code !== 409) throw e; }
    return s.json(null);
  }
  if (fn === "gs_lire") {
    if (!CODE || b.code !== CODE) return s.status(403).json({ error: "Code incorrect" });
    const r = await db.listDocuments(DB, CO, [Query.orderDesc("$createdAt"), Query.limit(100)]);
    return s.json(r.documents.map(d => JSON.parse(d.data)));
  }
  const w = await who(q);
  if (fn === "touch") { if (w) await touch(w.u); return s.json(null); }
  if (fn === "is_admin") return s.json(!!(w && isAdm(w.u)));
  if (!w || !isAdm(w.u)) return s.status(403).json({ error: "Accès administrateur requis." });
  if (fn === "orders_stamp") {
    const r = await db.listDocuments(DB, CO, [Query.orderDesc("$updatedAt"), Query.limit(1)]), d = r.documents[0];
    return s.json(r.total + "|" + (d ? d.$id + "|" + d.$updatedAt : ""));
  }
  if (fn === "orders_list") {
    const ds = await all(async off => (await db.listDocuments(DB, CO, [Query.orderDesc("$createdAt"), Query.limit(100), Query.offset(off)])).documents);
    return s.json(ds.map(d => { try { return { ...JSON.parse(d.data), id: d.$id, _at: d.$createdAt }; } catch { return null; } }).filter(Boolean));
  }
  if (fn === "order_update") {
    const ids = (Array.isArray(b.ids) ? b.ids : [b.id]).map(OID).filter(Boolean).slice(0, 300), p = b.patch || {}, up = {};
    if (p.status !== undefined) { if (!STATUTS.includes(p.status)) return s.status(400).json({ error: "État inconnu" }); up.status = p.status; }
    if (p.tracking !== undefined) up.tracking = clean(p.tracking, 60);
    if (p.archived !== undefined) { up.archived = !!p.archived; up.archivedAt = p.archived ? maintenant() : ""; }
    await par(ids, async id => {
      try { const d = await db.getDocument(DB, CO, id); await db.updateDocument(DB, CO, id, { data: JSON.stringify({ ...JSON.parse(d.data), ...up }) }); } catch (e) { ignore404(e); }
    });
    return s.json(null);
  }
  if (fn === "orders_delete") {
    const ids = (Array.isArray(b.ids) ? b.ids : []).map(OID).filter(Boolean).slice(0, 300);
    await par(ids, id => db.deleteDocument(DB, CO, id).catch(ignore404));
    return s.json(null);
  }
  if (fn === "set_password") {
    const pw = String(b.password || ""); if (pw.length < 8) return s.status(400).json({ error: "8 caractères minimum." });
    await users.updatePassword(w.u.$id, pw); return s.json(null);
  }
  if (fn === "clients") {
    const us = await all(async off => (await users.list([Query.limit(100), Query.offset(off)])).users);
    const ps = await all(async off => (await db.listDocuments(DB, CP, [Query.limit(100), Query.offset(off)])).documents);
    const pm = new Map(ps.map(p => [p.$id, p]));
    return s.json(us.filter(u => !isAdm(u)).map(u => { const p = pm.get(u.$id); return { id: u.$id, email: u.email, verified: u.emailVerification, approved: !!(p && p.approved), last_seen: (p && p.last_seen) || u.registration }; }));
  }
  if (fn === "approve") { await db.updateDocument(DB, CP, b.uid, { approved: true }); return s.json(null); }
  if (fn === "delete_client") {
    const t = await users.get(b.uid); if (isAdm(t)) return s.status(400).json({ error: "Impossible de supprimer un administrateur." });
    await users.delete(b.uid); await db.deleteDocument(DB, CP, b.uid).catch(() => {}); return s.json(null);
  }
  s.status(404).json({ error: "Inconnu" });
}));

let SITE = null;
const pack = buf => ({ buf, gz: zlib.gzipSync(buf), etag: '"' + crypto.createHash("md5").update(buf).digest("hex") + '"' });
app.get("/api/site", wrap(async (q, s) => {
  if (!SITE) { try { SITE = pack(Buffer.from(await st.getFileDownload(BK, "site-json"))); } catch (e) { if (e.code === 404) return s.json(null); throw e; } }
  s.set({ "Cache-Control": "no-cache", ETag: SITE.etag, "Content-Type": "application/json; charset=utf-8", Vary: "Accept-Encoding" });
  if (q.get("if-none-match") === SITE.etag) return s.status(304).end();
  if (/gzip/.test(q.get("accept-encoding") || "")) { s.set("Content-Encoding", "gzip"); return s.send(SITE.gz); }
  s.send(SITE.buf);
}));
app.put("/api/site", wrap(async (q, s) => {
  if (!await needAdmin(q, s)) return;
  const buf = Buffer.from(JSON.stringify(q.body));
  await st.deleteFile(BK, "site-json").catch(() => {});
  await st.createFile(BK, "site-json", InputFile.fromBuffer(buf, "site.json"));
  SITE = pack(buf);
  s.json({ ok: true });
}));
app.post("/api/upload", express.raw({ type: () => true, limit: "25mb" }), wrap(async (q, s) => {
  if (!await needAdmin(q, s)) return;
  const n = String(q.query.n || "f").replace(/[^\w.-]/g, "_"), id = ID.unique();
  await st.createFile(BK, id, InputFile.fromBuffer(q.body, n));
  s.json({ url: `${E}/storage/buckets/${BK}/files/${id}/view?project=${P}` });
}));

app.get("/", (q, s) => s.sendFile(path.join(__dirname, "index.html")));
app.use((q, s) => s.status(404).send("Page introuvable"));

app.listen(process.env.PORT || 3000, () => console.log("GABAO SHOP en ligne"));
require("./setup")({ db, st, users }, DB, BK, CO, CP)
  .catch(e => console.error("Configuration Appwrite :", e.message))
  .then(heal)
  .then(diagnose)
  .then(r => console.log("DIAG", JSON.stringify(r)))
  .catch(e => console.error("Diagnostic :", e.message));
