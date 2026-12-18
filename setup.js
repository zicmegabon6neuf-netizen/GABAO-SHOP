// Création automatique (et idempotente) de la base, des collections, du bucket et du compte admin.
const { Query, Permission, Role } = require("node-appwrite");
const ADMIN_ID = "6b24f9fb002a93d0d374"; // ID Auth du compte admin
module.exports = async ({ db, st, users }, DB, BK, CO, CP) => {
  const ok = async f => { try { return await f(); } catch (e) { if (e.code !== 409) console.warn("setup :", e.message); } };
  await ok(() => db.create(DB, "GABAO SHOP"));
  await ok(() => db.createCollection(DB, CO, "orders", [], false));
  await ok(() => db.createStringAttribute(DB, CO, "data", 50000, true));
  await ok(() => db.createCollection(DB, CP, "profiles", [], false));
  await ok(() => db.createBooleanAttribute(DB, CP, "approved", false, false));
  await ok(() => db.createStringAttribute(DB, CP, "last_seen", 40, false));
  await ok(() => st.createBucket(BK, "medias", [Permission.read(Role.any())], false, true, 30000000,
    ["mp4", "webm", "jpg", "jpeg", "png", "gif", "json"]));
  const em = process.env.ADMIN_EMAIL, pw = process.env.ADMIN_PASSWORD;
  if (em && pw) {
    let u = (await users.list([Query.equal("email", [em])])).users[0];
    if (!u) u = await users.get(ADMIN_ID).catch(() => null);
    if (!u) u = await users.create(ADMIN_ID, em, undefined, pw, "Admin");
    else if (process.env.ADMIN_FORCE_RESET === "1") await users.updatePassword(u.$id, pw);
    await users.updateLabels(u.$id, ["admin"]);
    await users.updateEmailVerification(u.$id, true);
  }
};
