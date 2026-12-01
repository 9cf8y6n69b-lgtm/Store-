// واجهة الداشبورد للبوتات المشتركة + بروكسي «لوحة البوت» (/b/<id>) لو الملف فيه داشبورد
const http = require("http");
const crypto = require("crypto");
const Inst = require("../instances/manager");
const St = require("./utils/store");
const Subs = require("./utils/subs");

const SECRET = crypto.createHash("sha256").update(`${process.env.DASH_PASSWORD || ""}|${process.env.TOKEN || ""}|bot-dash`).digest();
const sig = (id, key) => crypto.createHmac("sha256", SECRET).update(`${id}|${key}`).digest("hex");
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const idOk = v => /^\d{15,25}$/.test(String(v || ""));
const base = () => String(process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || "").replace(/\/$/, "");
const TTL = 8 * 3600;

function mount(app, { gld, h }) {
    const need = () => { const g = gld(); if (!g) throw new Error("البوت مب موجود في السيرفر — تأكد من GUILD_ID"); return g; };
    // ───────── الداشبورد ─────────
    app.get("/api/v/inst", h(async () => {
        const g = need(), name = id => g.members.cache.get(id)?.displayName || id, prods = St.products();
        return {
            base: base(),
            list: Inst.list().map(it => {
                const v = Inst.view(it), sub = Subs.all().find(s => s.instanceId === it.id), p = prods.find(x => x.id === it.productId);
                return { ...v, user: name(it.userId), product: p ? (p.botName || p.name) : "—", subId: sub?.id || 0, subExpires: sub?.expires || 0, subState: sub ? Subs.state(sub) : "", link: it.dashboard ? `${base()}/b/${it.id}?k=${it.dashKey}` : "", pass: it.dashPass };
            }),
            products: prods.filter(p => p.file && p.mode !== "send").map(p => ({ id: p.id, name: p.botName || p.name, months: p.months }))
        };
    }));
    app.post("/api/v/inst/action", h(async b => {
        const id = Number(b.id), it = Inst.get(id); if (!it) throw new Error("البوت مب موجود");
        switch (b.action) {
            case "start": case "stop": case "restart": await Inst[b.action](id); return;
            case "suspend": await Inst.setSuspended(id, true); return;
            case "resume": await Inst.setSuspended(id, false); return;
            case "remove": { const sub = Subs.all().find(s => s.instanceId === id); if (sub) Subs.remove(sub.id); await Inst.remove(id); return; }
            case "extend": { const d = Math.max(1, Math.min(3650, Number(b.days) || 30)), sub = Subs.all().find(s => s.instanceId === id); if (sub) Subs.extend(sub.id, d); Inst.extend(id, d); await Inst.setSuspended(id, false); return; }
            case "resetpass": return { pass: Inst.resetDashPass(id) };
            default: throw new Error("إجراء غير معروف");
        }
    }));
    app.post("/api/v/inst/presence", h(async b => ({ presence: Inst.setPresence(Number(b.id), b) })));
    app.post("/api/v/inst/logs", h(async b => ({ logs: Inst.logsOf(Number(b.id)) })));
    // إضافة مشترك يدوي (من الداشبورد بدون طلب)
    app.post("/api/v/inst/create", h(async b => {
        need(); const fs = require("fs"), p = St.products().find(x => x.id === Number(b.productId));
        if (!p?.file || !fs.existsSync(St.filePath(p.file))) throw new Error("اختر منتج له ملف بوت");
        if (!idOk(b.userId)) throw new Error("ايدي العضو غلط");
        const days = Math.max(0, Math.min(3650, Number(b.days) || Math.round(Number(p.months || 0) * 30)));
        const it = await Inst.create({ name: p.botName || p.name, productId: p.id, orderId: 0, userId: b.userId, guildId: b.guildId, token: b.token, buffer: fs.readFileSync(St.filePath(p.file)), fileName: p.file.name, days });
        await Inst.start(it.id).catch(() => {});
        Subs.add({ userId: b.userId, name: p.botName || p.name, emoji: "🤖", days: days || 3650, orderId: 0, instanceId: it.id });
        return { id: it.id };
    }));

    // ───────── بروكسي لوحة البوت ─────────
    const cookieOk = (q, it) => { const m = new RegExp(`(?:^|;\\s*)nb_${it.id}=([^;]+)`).exec(q.headers.cookie || ""); return !!m && same(m[1], sig(it.id, it.dashKey)); };
    const route = /^\/b\/(\d+)(\/.*)?$/;
    app.all(route, (q, r) => {
        const id = Number(q.params[0]), it = Inst.get(id);
        if (!it || !it.dashboard) return r.status(404).send("مب موجود");
        const P = `/b/${id}`, rest = q.params[1];
        // الدخول بالرابط الخاص: ?k=<المفتاح> ← كوكي ← تحويل
        if (q.query.k !== undefined) {
            if (!same(String(q.query.k), it.dashKey)) return r.status(403).send("الرابط مب صحيح");
            const secure = q.secure || q.headers["x-forwarded-proto"] === "https";
            r.setHeader("Set-Cookie", `nb_${id}=${sig(id, it.dashKey)}; HttpOnly; SameSite=Lax; Path=${P}; Max-Age=${TTL}${secure ? "; Secure" : ""}`);
            return r.redirect(P + "/");
        }
        if (!cookieOk(q, it)) return r.status(403).send("افتح الرابط الخاص بلوحة بوتك من «اشتراكاتي»");
        if (!rest) return r.redirect(P + "/");
        const port = Inst.portOf(id); if (!port) return r.status(503).send("البوت مطفي الحين");
        const headers = { ...q.headers, host: `127.0.0.1:${port}`, "accept-encoding": "identity" };
        // ما نمرر كوكيات الداشبورد الرئيسية ولا كوكيات البروكسي لكود البوت
        headers.cookie = String(q.headers.cookie || "").split(/;\s*/).filter(c => c && !/^(nova_sess|nb_\d+)=/.test(c)).join("; ");
        if (!headers.cookie) delete headers.cookie; delete headers.authorization;
        let payload = null;
        if (q.body && typeof q.body === "object" && Object.keys(q.body).length && /json/.test(q.headers["content-type"] || "")) { payload = Buffer.from(JSON.stringify(q.body)); headers["content-length"] = payload.length; }
        const url = q.originalUrl.slice(P.length) || "/";
        const pr = http.request({ host: "127.0.0.1", port, method: q.method, path: url, headers }, res => {
            const hd = { ...res.headers }, type = String(hd["content-type"] || "");
            if (typeof hd.location === "string" && hd.location.startsWith("/") && !hd.location.startsWith("//")) hd.location = P + hd.location;
            if (hd["set-cookie"]) hd["set-cookie"] = hd["set-cookie"].map(c => c.replace(/;\s*Path=\/?(;|$)/i, `; Path=${P}/$1`).replace(/;\s*Domain=[^;]+/i, ""));
            if (/text\/html|text\/css/.test(type)) {
                const parts = []; res.on("data", c => parts.push(c)); res.on("end", () => {
                    let body = Buffer.concat(parts).toString("utf8");
                    if (/text\/css/.test(type)) body = body.replace(/url\((['"]?)\/(?!\/)/g, `url($1${P}/`);
                    else {
                        body = body.replace(/(\s(?:href|src|action|poster)=)(["'])\/(?!\/)/gi, `$1$2${P}/`);
                        const inject = `<script>(function(){var P="${P}";function f(u){return typeof u==="string"&&u.charAt(0)==="/"&&u.charAt(1)!=="/"&&u.indexOf(P+"/")!==0?P+u:u}var F=window.fetch;window.fetch=function(u,o){if(u&&u.url){try{var x=new URL(u.url);if(x.origin===location.origin)u=new Request(f(x.pathname+x.search),u)}catch(e){}}return F.call(this,f(u),o)};var X=XMLHttpRequest.prototype.open;XMLHttpRequest.prototype.open=function(m,u){arguments[1]=f(u);return X.apply(this,arguments)}})();</script>`;
                        body = /<head[^>]*>/i.test(body) ? body.replace(/<head[^>]*>/i, m => m + inject) : inject + body;
                    }
                    const out = Buffer.from(body); delete hd["content-length"]; delete hd["content-encoding"]; hd["content-length"] = out.length;
                    r.writeHead(res.statusCode, hd); r.end(out);
                });
            } else { r.writeHead(res.statusCode, hd); res.pipe(r); }
        });
        pr.on("error", () => { if (!r.headersSent) r.status(502).send("البوت ما رد"); });
        if (payload) pr.end(payload); else q.readable && !q._body ? q.pipe(pr) : pr.end();
    });
}
module.exports = { mount };
