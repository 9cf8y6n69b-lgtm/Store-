// يُحمَّل قبل ملف البوت (node -r): يخلّي المنصة تتحكم بحالة البوت (بث/لعب/متصل...) من غير ما نعدّل كود البوت
const Module = require("module");
const origLoad = Module._load;
const clients = new Set();
let wanted = null;
try { wanted = JSON.parse(process.env.NOVA_PRESENCE || "null"); } catch {}

function apply(client, p) {
    p = p || wanted; if (!client || !client.user || !p) return;
    const TYPES = { Playing: 0, Streaming: 1, Listening: 2, Watching: 3, Custom: 4, Competing: 5 };
    const act = p.text ? [{ name: String(p.text).slice(0, 128), type: TYPES[p.type] ?? 0, ...(p.type === "Streaming" && p.url ? { url: p.url } : {}), ...(p.type === "Custom" ? { state: String(p.text).slice(0, 128), name: "Custom Status" } : {}) }] : [];
    try { client.user.setPresence({ status: p.status || "online", activities: act }); } catch {}
}
Module._load = function (request) {
    const m = origLoad.apply(this, arguments);
    if (request === "discord.js" && m && m.Client && m.Client.prototype && !m.Client.prototype.__novaHooked) {
        const proto = m.Client.prototype, login = proto.login;
        Object.defineProperty(proto, "__novaHooked", { value: true });
        proto.login = function (...a) {
            clients.add(this);
            const go = () => { apply(this); setTimeout(() => apply(this), 4000); setTimeout(() => apply(this), 15000); };
            this.once("clientReady", go); this.once("ready", go);
            return login.apply(this, a);
        };
    }
    return m;
};
process.on("message", msg => {
    if (!msg || msg.type !== "presence") return;
    wanted = msg.presence; for (const c of clients) apply(c, wanted);
});
