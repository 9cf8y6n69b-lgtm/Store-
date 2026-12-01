// ═══════════════════════════════════════════════
//  Norv Store • استبدال الإيموجيات الافتراضية بالمصممة
//  أي إيموجي عادي في رسائل البوت (محتوى، إمبيد، أزرار، قوائم) يتحول تلقائي لإيموجي Norv Store،
//  وأي إيموجي ما له بديل ينحذف. يشتغل على مستوى الـ REST فيغطي كل أوامر البوت.
// ═══════════════════════════════════════════════
const Pro = require("./prodb");

// مفتاح الإيموجي المصمم ← الإيموجيات الافتراضية اللي يحل مكانها
const GROUPS = {
    reject: "❌ ✖ ✕ ✗ ❎", accept: "✅ ✔ ☑", ban: "⛔ 🚫 🛑 🔞", warning: "⚠", siren: "🚨 🚔", bot: "🤖", addon: "🧩",
    a_hourglass: "⏳ ⌛", clock: "⏰ ⏱ ⏲ 🕒 🕐 ⌚ 🕰", a_load: "🔄 🔁 🔂 ♻ 🔃", transfer: "🔀 ⇄ ↔ ↪ ↩ ↔️",
    dot_on: "🟢 🔵 🟣", dot_bad: "🔴", dot_mid: "🟡 🟠", dot_off: "⚪ ⚫ ◯ ⭕", dot: "🔹 🔸 ▫ ▪ 🔘",
    speaker: "🔊 🔉 🔈 📢", mic: "🎙 🎤", micoff: "🔇 🔕", support: "🎧 🛟", music: "🎵 🎶 🎼 🎷", star: "⭐ 🌟 💫", trophy: "🏆 🥇 🥈 🥉 🏅",
    card: "💳", coin: "💰 🪙 💵 💲 💸", heart: "💜 ❤ 💙 💚 💛 🧡 🖤 🤍 ♥ ❣ 💖", lock: "🔒 🔐", unlock: "🔓", key: "🔑 🗝",
    deal: "🧾", note: "📝 📋 📕 📗 📘 📙 🗒", transcript: "📜 📄 📃 📑 🗞", user: "👤 👥 🆔 🙋 🧑", shield: "🛡 👮 ⚖ 🛂", tkcrown: "👑 ♛ ♔",
    package: "📦 🗃", type: "🏷 📛", link: "🔗 ⛓", image: "📷 📸 🖼 🎞", panel: "🖥 🗂 📁 📂 💻 🖱 🗄", rocket: "🚀 🛸", chat: "💬 📨 📩 📧 ✉ 💭 🗨", megaphone: "📣 📡",
    gift: "🎁", sparkle: "✨ 🎉 🎊 🆕 💡 🍀 🌈 🎇 🪄", order: "🛒 🛍", flag: "📍 📌 🚩 ⚑", palette: "🎨", game: "🎲 🎮 🔫 🕹 🎯", upgrade: "📥 📤 ⬆ 🔼 ⏫ 📈", hammer: "🔨 🛠 ⚒", wrench: "🔧",
    fire: "🔥", call: "🔔 🛎", plus: "➕", minus: "➖", trash: "🗑 🧹 🧺", edit: "✏ ✎ 🖊 🖋 ✍", info: "ℹ 🔎 🔍", search: "🔍 🔎",
    chart: "📊 📉", calendar: "📅 📆 🗓", home: "🏠 🏡 ⌂", percent: "🎟", tkgold: "💎 💍", eye: "👁 👀 🙈 🙉 🙊", kick: "🚪 👢 🥾", gear: "⚙ 🎚 🎛", bolt: "⚡",
    play: "▶ ⏯ ⏵", pause: "⏸", stop: "⏹ ⏺", next: "⏭ ⏩", camera: "📺 🎥 📹", history: "🕓 🔙 ⏪ ⏮", panel2: "", verified: "🎖 ✳ ❇", tag: "🔖",
    n1: "1️⃣", n2: "2️⃣", n3: "3️⃣", n4: "4️⃣", n5: "5️⃣"
};
const MAP = {};
for (const [key, list] of Object.entries(GROUPS)) for (const e of list.split(/\s+/).filter(Boolean)) MAP[e.replace(/\uFE0F/g, "")] = key;
MAP["🔍"] = "search"; MAP["ℹ"] = "info"; MAP["🔎"] = "search";

// إيموجي حقيقي: خارج الـ BMP، أو داخل BMP لكن مع FE0F، أو من القائمة أعلاه (بدون FE0F)
const RE = /(?:\p{Regional_Indicator}{2})|(?:[0-9#*]\uFE0F?\u20E3)|(?:(?:\p{Extended_Pictographic}|\p{Emoji_Presentation})(?:\uFE0F|\p{Emoji_Modifier})*(?:\u200D(?:\p{Extended_Pictographic}|\p{Emoji_Presentation})(?:\uFE0F|\p{Emoji_Modifier})*)*)/gu;
const isEmoji = m => { const norm = m.replace(/\uFE0F/g, ""); return /^[0-9#*]\u20E3$/.test(norm) || m.codePointAt(0) > 0xffff || m.includes("\uFE0F") || norm in MAP || /\u200D/.test(m); };

const guildId = () => process.env.GUILD_ID || "";
const emap = () => Pro.get("void_emojis_" + guildId()) || {};

function markup(m) {
    const norm = m.replace(/\uFE0F/g, ""), key = MAP[norm] || MAP[[...norm][0]];   // الأول من التسلسل لو ما انوجد كامل
    return key ? (emap()[key] || "") : "";
}
const RE_SP = new RegExp(RE.source + "[ ]?", "gu");
// نص يدعم الإيموجي المخصص (محتوى، عنوان، وصف، حقول): نحط الإيموجي المصمم، وإذا ما له بديل ينحذف مع مسافته
const txt = s => (typeof s === "string" ? s.replace(RE_SP, m => { const e = m.replace(/ $/, ""); if (!isEmoji(e)) return m; const mk = markup(e); return mk ? mk + (m.endsWith(" ") ? " " : "") : ""; }) : s);
// نص ما يدعم إيموجي مخصص (زر، placeholder، فوتر، اسم الكاتب): نشيل الإيموجي
const strip = s => (typeof s === "string" ? s.replace(RE_SP, m => (isEmoji(m.replace(/ $/, "")) ? "" : m)).trim() : s);

function fixEmoji(c) {
    const e = c.emoji; if (!e || typeof e !== "object") return;
    if (e.id) return;                                               // مخصص أصلاً
    const mk = e.name ? markup(e.name) : "", m = /^<(a?):(\w+):(\d+)>$/.exec(mk);
    if (m) c.emoji = { id: m[3], name: m[2], animated: !!m[1] }; else delete c.emoji;
}
function comp(c) {
    if (!c || typeof c !== "object") return;
    if (typeof c.content === "string") c.content = txt(c.content);           // V2 نص
    if (c.emoji) fixEmoji(c);
    if (typeof c.label === "string") { const l = strip(c.label); c.label = l || (c.type === 3 || c.emoji || c.type === 4 ? l : "\u200e") || "\u200e"; if (!c.label) c.label = "\u200e"; }
    if (typeof c.placeholder === "string") c.placeholder = strip(c.placeholder);
    if (typeof c.description === "string") c.description = strip(c.description);
    if (Array.isArray(c.components)) c.components.forEach(comp);
    if (c.accessory) comp(c.accessory);
    if (Array.isArray(c.options)) c.options.forEach(comp);
}
function emb(e) {
    if (!e || typeof e !== "object") return;
    if (e.title) e.title = txt(e.title); if (e.description) e.description = txt(e.description);
    if (e.footer && e.footer.text) e.footer.text = strip(e.footer.text);
    if (e.author && e.author.name) e.author.name = strip(e.author.name);
    for (const f of e.fields || []) { f.name = txt(f.name) || "‎"; f.value = txt(f.value) || "‎"; }
}
function walk(b) {
    if (!b || typeof b !== "object" || Buffer.isBuffer(b)) return;
    if (typeof b.content === "string") b.content = txt(b.content);
    if (Array.isArray(b.embeds)) b.embeds.forEach(emb);
    if (Array.isArray(b.components)) b.components.forEach(comp);
    if (typeof b.title === "string" && b.custom_id) b.title = strip(b.title);    // عنوان المودال
    if (b.data && typeof b.data === "object") walk(b.data);                      // رد التفاعلات
}

function install(client) {
    const rest = client && client.rest; if (!rest || rest.__emojified) return;
    rest.__emojified = true;
    const orig = rest.request.bind(rest);
    rest.request = options => {
        try {
            const route = String((options && options.fullRoute) || "");
            if (/\/reactions\//.test(route)) {            // تفاعلات البوت نفسه (✅ ❌) تتحول لإيموجي مصمم
                const m = /\/reactions\/([^/]+)\/@me/.exec(route);
                if (m) { const e = decodeURIComponent(m[1]).replace(/\uFE0F/g, ""), key = e === "✅" ? "accept" : e === "❌" ? "reject" : null, mk = key && /^<(a?):(\w+):(\d+)>$/.exec(emap()[key] || ""); if (mk) options.fullRoute = route.replace(m[1], encodeURIComponent(`${mk[2]}:${mk[3]}`)); }
            } else if (options && options.body && typeof options.body === "object" && /\/(messages|callback)(\/|$)|\/webhooks\//.test(route)) walk(options.body);
        } catch (e) { console.error("[emojify]", e.message); }
        return orig(options);
    };
}
module.exports = { install, txt, strip, walk, MAP, RE };
