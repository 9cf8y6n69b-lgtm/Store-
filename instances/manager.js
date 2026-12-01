// ═══════════════════════════════════════════════
//  Norv Store • بوتات من ملفات (المنتج = ملف بوت)
//  العميل يدفع ← يحط التوكن وايدي السيرفر ← يستخرج الملف ويشغّله كعملية مستقلة بتوكنه
//  تحكم: تشغيل / إطفاء / إعادة / حالة البوت (بث...) / سجل / لوحة خاصة لو البوت فيه داشبورد
// ═══════════════════════════════════════════════
const fs = require("fs");
const path = require("path");
const net = require("net");
const crypto = require("crypto");
const { spawn } = require("child_process");
const AdmZip = require("./zip");

const ROOT = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(__dirname, "..", "data");
const DIR = path.join(ROOT, "instances"), DB = path.join(ROOT, "instances.json");
fs.mkdirSync(DIR, { recursive: true });

const MAX_LOG = 250, MAX_FILE = 60 * 1024 * 1024, MAX_UNZIPPED = 150 * 1024 * 1024;
const rt = new Map();          // id → { proc, state, logs[], restarts[], startedAt, port, error }
let db = (() => { try { return JSON.parse(fs.readFileSync(DB, "utf8")); } catch { return { seq: 0, items: {} }; } })();
const save = () => { fs.writeFileSync(DB + ".tmp", JSON.stringify(db), { mode: 0o600 }); fs.renameSync(DB + ".tmp", DB); };
const get = id => db.items[String(id)] || null;
const list = () => Object.values(db.items).sort((a, b) => b.id - a.id);
const rand = n => crypto.randomBytes(n).toString("hex");
const R = id => { if (!rt.has(id)) rt.set(id, { proc: null, state: "stopped", logs: [], restarts: [], startedAt: 0, error: "" }); return rt.get(id); };
const log = (id, line) => { const r = R(id); for (const l of String(line).split(/\r?\n/)) if (l.trim()) r.logs.push(`${new Date().toLocaleTimeString("en-GB")} ${l.slice(0, 400)}`); if (r.logs.length > MAX_LOG) r.logs.splice(0, r.logs.length - MAX_LOG); };
const dirOf = id => path.join(DIR, String(id));

// ───────── فحص الملف واستخراجه ─────────
function inspect(buf, fileName) {
    const isZip = /\.zip$/i.test(fileName) || (buf[0] === 0x50 && buf[1] === 0x4b);
    if (!isZip) { if (!/\.(c|m)?js$/i.test(fileName)) throw new Error("الملف لازم يكون zip أو ملف js"); return { kind: "js", entry: path.basename(fileName) }; }
    const zip = new AdmZip(buf), entries = zip.getEntries().filter(e => !e.isDirectory);
    if (!entries.length) throw new Error("الملف فاضي");
    let total = 0; for (const e of entries) total += e.header.size; if (total > MAX_UNZIPPED) throw new Error("الملف بعد فك الضغط كبير واجد");
    // لو كل شي داخل مجلد واحد نشيله
    const tops = new Set(entries.map(e => e.entryName.split("/")[0])); const strip = tops.size === 1 && entries.every(e => e.entryName.includes("/")) ? [...tops][0] + "/" : "";
    const names = entries.map(e => e.entryName.slice(strip.length));
    const read = n => { const e = entries.find(x => x.entryName.slice(strip.length) === n); return e ? e.getData().toString("utf8") : null; };
    let manifest = {}; try { manifest = JSON.parse(read("norv.json") || read("nova.json") || "{}"); } catch {}
    let pkg = {}; try { pkg = JSON.parse(read("package.json") || "{}"); } catch {}
    const entry = manifest.entry || pkg.main || ["index.js", "bot.js", "main.js", "src/index.js", "app.js"].find(n => names.includes(n));
    if (!entry || !names.includes(entry)) throw new Error('ما لقيت ملف التشغيل (index.js). حط ملف norv.json فيه entry باسم ملف التشغيل، أو package.json فيه main');
    let dash = manifest.dashboard;
    if (dash === undefined) { // اكتشاف تلقائي: البوت يسمع على بورت
        const src = [entry, "index.js", "dashboard.js", "server.js"].filter((n, i, a) => names.includes(n) && a.indexOf(n) === i).map(read).join("\n");
        dash = /process\.env\.PORT|\.listen\s*\(/.test(src);
    }
    return { kind: "zip", entry, strip, dashboard: !!dash, needInstall: !!(pkg.dependencies && Object.keys(pkg.dependencies).length) && !names.some(n => n.startsWith("node_modules/")), nodeArgs: manifest.nodeArgs || [] };
}
function extract(buf, id, info) {
    const dir = dirOf(id); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
    if (info.kind === "js") { fs.writeFileSync(path.join(dir, info.entry), buf); return; }
    const zip = new AdmZip(buf);
    for (const e of zip.getEntries()) {
        if (e.isDirectory) continue;
        const rel = e.entryName.slice(info.strip.length); if (!rel) continue;
        const target = path.resolve(dir, rel);
        if (!target.startsWith(dir + path.sep)) continue;              // حماية zip-slip
        fs.mkdirSync(path.dirname(target), { recursive: true }); fs.writeFileSync(target, e.getData());
    }
}
const runCmd = (cmd, args, cwd, id, timeout = 240000) => new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { cwd, env: { PATH: process.env.PATH, HOME: process.env.HOME || "/tmp", npm_config_cache: path.join(ROOT, ".npm-cache") }, shell: false });
    const t = setTimeout(() => { p.kill("SIGKILL"); reject(new Error("انتهى وقت التثبيت")); }, timeout);
    p.stdout.on("data", d => log(id, d)); p.stderr.on("data", d => log(id, d));
    p.on("exit", c => { clearTimeout(t); c === 0 ? resolve() : reject(new Error(`فشل التثبيت (${c})`)); });
    p.on("error", e => { clearTimeout(t); reject(e); });
});

// ───────── إنشاء ─────────
async function create({ name, productId, orderId, userId, guildId, token, buffer, fileName, days }) {
    token = String(token || "").trim(); guildId = String(guildId || "").trim();
    if (!/^[\w-]{20,}\.[\w-]{5,}\.[\w-]{20,}$/.test(token)) throw new Error("التوكن شكله غلط");
    if (!/^\d{15,25}$/.test(guildId)) throw new Error("ايدي السيرفر غلط");
    if (buffer.length > MAX_FILE) throw new Error("الملف كبير واجد");
    const info = inspect(buffer, fileName);
    const id = ++db.seq;
    const it = { id, name: String(name || "بوت").slice(0, 60), productId, orderId: orderId || 0, userId: String(userId || ""), guildId, token, created: Date.now(), expires: days ? Date.now() + days * 864e5 : 0,
        enabled: true, suspended: false, presence: { status: "online", type: "Playing", text: "", url: "" }, entry: info.entry, kind: info.kind, dashboard: !!info.dashboard, dashPass: rand(8), dashKey: rand(12), nodeArgs: info.nodeArgs || [], port: 0 };
    db.items[String(id)] = it; save();
    try {
        log(id, "جاري استخراج الملف...");
        extract(buffer, id, info);
        if (info.needInstall) { log(id, "تثبيت المكتبات..."); await runCmd("npm", ["install", "--omit=dev", "--no-audit", "--no-fund", "--ignore-scripts"], dirOf(id), id); }
        fs.copyFileSync(path.join(__dirname, "hook.js"), path.join(dirOf(id), ".nova-hook.js"));
    } catch (e) { delete db.items[String(id)]; save(); fs.rmSync(dirOf(id), { recursive: true, force: true }); throw e; }
    return it;
}

// ───────── تشغيل ─────────
async function freePort(from = 41000) {
    for (let p = from; p < from + 3000; p++) {
        if ([...db.items ? Object.values(db.items) : []].some(x => x.port === p && rt.get(x.id)?.proc)) continue;
        const ok = await new Promise(r => { const s = net.createServer().once("error", () => r(false)).once("listening", () => s.close(() => r(true))).listen(p, "127.0.0.1"); });
        if (ok) return p;
    }
    throw new Error("ما فيه بورت فاضي");
}
async function start(id) {
    const it = get(id); if (!it) throw new Error("البوت غير موجود");
    const r = R(it.id); if (r.proc) return;
    if (it.suspended) throw new Error("البوت معلّق (الاشتراك منتهي)");
    it.enabled = true; it.port = await freePort(); save();
    const env = {
        PATH: process.env.PATH, HOME: dirOf(it.id), NODE_ENV: "production", NODE_OPTIONS: "--max-old-space-size=300",
        TOKEN: it.token, DISCORD_TOKEN: it.token, BOT_TOKEN: it.token, GUILD_ID: it.guildId, OWNER_ID: it.userId, PORT: String(it.port), HOST: "127.0.0.1",
        DASH_PASSWORD: it.dashPass, DASHBOARD_PASSWORD: it.dashPass, ADMIN_PASSWORD: it.dashPass, PASSWORD: it.dashPass,
        DATA_DIR: path.join(dirOf(it.id), "data"), NOVA_PRESENCE: JSON.stringify(it.presence || null), TZ: process.env.TZ || "Asia/Riyadh"
    };
    fs.mkdirSync(env.DATA_DIR, { recursive: true });
    const args = ["-r", path.join(dirOf(it.id), ".nova-hook.js"), ...(it.nodeArgs || []), it.entry];
    r.state = "starting"; r.error = ""; r.startedAt = Date.now();
    log(it.id, `▶ تشغيل ${it.entry} (بورت ${it.port})`);
    const p = spawn(process.execPath, args, { cwd: dirOf(it.id), env, stdio: ["ignore", "pipe", "pipe", "ipc"] });
    r.proc = p;
    p.stdout.on("data", d => { log(it.id, d); if (r.state === "starting" && /جاهز|ready|logged in|online|شغال|started/i.test(String(d))) r.state = "online"; });
    p.stderr.on("data", d => log(it.id, d));
    setTimeout(() => { if (r.proc === p && r.state === "starting") r.state = "online"; }, 8000);
    p.on("error", e => { r.error = e.message; log(it.id, "خطأ: " + e.message); });
    p.on("exit", (code, sig) => {
        r.proc = null; log(it.id, `⏹ توقف (${sig || code})`);
        const cur = get(it.id); if (!cur) return;
        if (cur.enabled && !cur.suspended && sig !== "SIGTERM") {
            const now = Date.now(); r.restarts = r.restarts.filter(t => now - t < 10 * 60 * 1000); r.restarts.push(now);
            if (r.restarts.length > 5) { r.state = "error"; r.error = "يتعطل كل شوي، تم إيقافه"; cur.enabled = false; save(); return; }
            r.state = "starting"; setTimeout(() => start(it.id).catch(() => {}), 4000);
        } else r.state = "stopped";
    });
}
async function stop(id, keepEnabled = false) {
    const it = get(id); if (!it) throw new Error("البوت غير موجود");
    if (!keepEnabled) { it.enabled = false; save(); }
    const r = R(it.id); if (!r.proc) { r.state = "stopped"; return; }
    await new Promise(res => { const p = r.proc; const t = setTimeout(() => { try { p.kill("SIGKILL"); } catch {} }, 5000); p.once("exit", () => { clearTimeout(t); res(); }); try { p.kill("SIGTERM"); } catch { res(); } });
    r.state = "stopped";
}
async function restart(id) { await stop(id, true); const it = get(id); if (it) { it.enabled = true; save(); } await start(id); }
async function remove(id) { await stop(id).catch(() => {}); delete db.items[String(id)]; save(); rt.delete(Number(id)); fs.rmSync(dirOf(id), { recursive: true, force: true }); }
function setPresence(id, p) {
    const it = get(id); if (!it) throw new Error("البوت غير موجود");
    const TY = ["Playing", "Streaming", "Listening", "Watching", "Competing", "Custom"], ST = ["online", "idle", "dnd", "invisible"];
    it.presence = { status: ST.includes(p.status) ? p.status : "online", type: TY.includes(p.type) ? p.type : "Playing", text: String(p.text || "").slice(0, 128), url: /^https?:\/\/(www\.)?(twitch\.tv|youtube\.com|youtu\.be)\//i.test(p.url || "") ? p.url : "" };
    if (it.presence.type === "Streaming" && !it.presence.url) throw new Error("البث يحتاج رابط تويتش أو يوتيوب");
    save(); const r = R(it.id); if (r.proc?.connected) r.proc.send({ type: "presence", presence: it.presence }); return it.presence;
}
function setSuspended(id, v) { const it = get(id); if (!it) return; it.suspended = !!v; save(); if (v) return stop(id, true); if (it.enabled) return start(id).catch(() => {}); }
function extend(id, days) { const it = get(id); if (!it) return; it.expires = Math.max(Date.now(), it.expires || 0) + days * 864e5; save(); return it; }
function resetDashPass(id) { const it = get(id); if (!it) return; it.dashPass = rand(8); save(); return it.dashPass; }
const view = it => { const r = R(it.id); return { id: it.id, name: it.name, userId: it.userId, guildId: it.guildId, orderId: it.orderId, productId: it.productId, created: it.created, expires: it.expires, suspended: it.suspended, enabled: it.enabled, presence: it.presence, dashboard: it.dashboard, state: r.state, error: r.error, uptime: r.proc ? Date.now() - r.startedAt : 0, port: it.port }; };
const logsOf = id => R(Number(id)).logs.slice(-120);
const portOf = id => { const it = get(id); return it && R(it.id).proc ? it.port : 0; };
function boot() { for (const it of list()) if (it.enabled && !it.suspended) start(it.id).catch(e => log(it.id, "فشل التشغيل: " + e.message)); }
process.on("exit", () => { for (const r of rt.values()) try { r.proc?.kill("SIGTERM"); } catch {} });

module.exports = { inspect, create, start, stop, restart, remove, setPresence, setSuspended, extend, resetDashPass, get, list, view, logsOf, portOf, boot };
