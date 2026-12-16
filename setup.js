// Création automatique (et idempotente) de la base, des collections, du bucket et du compte admin.
const { Query, ID, Permission, Role } = require("node-appwrite");
module.exports = async ({ db, st, users }, DB, BK) => {
  const ok = async f => { try { return await f(); } catch (e) { if (e.code !== 409) throw e; } };
  await ok(() => db.create(DB, "GABAO SHOP"));
  await ok(() => db.createCollection(DB, "orders", "orders", [], false));
  await ok(() => db.createStringAttribute(DB, "orders", "data", 50000, true));
  await ok(() => db.createCollection(DB, "profiles", "profiles", [], false));
  await ok(() => db.createBooleanAttribute(DB, "profiles", "approved", false, false));
  await ok(() => db.createStringAttribute(DB, "profiles", "last_seen", 40, false));
  await ok(() => st.createBucket(BK, "medias", [Permission.read(Role.any())], false, true, 30000000,
    ["mp4", "webm", "jpg", "jpeg", "png", "gif", "json"]));
  const em = process.env.ADMIN_EMAIL, pw = process.env.ADMIN_PASSWORD;
  if (em && pw) {
    let u = (await users.list([Query.equal("email", [em])])).users[0];
    if (!u) u = await users.create(ID.unique(), em, undefined, pw, "Admin");
    else await users.updatePassword(u.$id, pw);
    await users.updateLabels(u.$id, ["admin"]);
    await users.updateEmailVerification(u.$id, true);
  }
};
