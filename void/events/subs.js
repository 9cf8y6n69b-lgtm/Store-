// ═══════════════════════════════════════════════
//  Norv Store • اشتراكاتي
//  لوحة بصورة + زر «اشتراكاتي» ← العضو يشوف اشتراكاته ويتحكم: تجديد / تذكير / إلغاء
//  + تذكير تلقائي في الخاص قبل الانتهاء
// ═══════════════════════════════════════════════
const client = require("../index");
const EmV = require("../utils/void"), em = (key, fb) => EmV.btnEmoji(client.guilds.cache.get(process.env.GUILD_ID) || { id: "0" }, key) || fb;
const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder, AttachmentBuilder } = require("discord.js");
const Subs = require("../utils/subs");
const St = require("../utils/store");
const banner = require("../../banner");

const EPH = 64, COLOR = 0xc9ad88;

async function panelPayload(withImage = true) {
    const c = Subs.cfg(), title = String(c.title || "تحكم باشتراكاتك بكل سهولة!"), sub = String(c.sub || "تقدر تشوف اشتراكاتك ووقت انتهائها وتتحكم فيها بضغطة زر.");
    let img = null;
    if (withImage && c.banner !== false) {
        const own = require("path").join(__dirname, "..", "..", "assets", "subs_panel.png");   // تصميم «التحكم بالاشتراكات»
        try { img = require("fs").existsSync(own) ? require("fs").readFileSync(own) : await banner.panelCard({ title, sub, chips: ["المدة", "التذكير", "التجديد"] }); } catch (e) { console.error("[SUBS] panel image:", e.message); }
    }
    const e = new EmbedBuilder().setColor(COLOR).setTitle("🧩 اشتراكاتي").setDescription(sub).setFooter({ text: "Norv Store" });
    if (img) e.setImage("attachment://subs.png");
    return {
        embeds: [e], files: img ? [new AttachmentBuilder(img, { name: "subs.png" })] : [],
        components: [new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId("sb:open").setLabel("اشتراكاتي").setEmoji(em("subs", "🧩")).setStyle(ButtonStyle.Secondary))]
    };
}
// يرسل اللوحة؛ لو فشل بالصورة يعيد بدون صورة، ولو فشل مرة ثانية يرمي السبب الحقيقي (صلاحيات الروم مثلاً)
async function sendPanel(channel) {
    const me = channel.guild?.members?.me, need = ["ViewChannel", "SendMessages", "EmbedLinks", "AttachFiles"];
    if (me) { const miss = need.filter(p => !channel.permissionsFor(me)?.has(p)); if (miss.length) throw new Error(`البوت ما عنده صلاحيات في ${channel}: ${miss.join("، ")}`); }
    try { return await channel.send(await panelPayload(true)); }
    catch (e) { console.error("[SUBS] send with image failed:", e.message); return channel.send(await panelPayload(false)); }
}

const line = s => `${Subs.ICON[Subs.state(s)]} ${s.emoji} **${s.name}** — ${s.status === "cancelled" ? "ملغي" : `${Subs.left(s) <= 0 ? "انتهى" : "ينتهي"} <t:${Subs.ts(s.expires)}:R>`}`;

function listView(uid) {
    const subs = Subs.ofUser(uid);
    const e = new EmbedBuilder().setColor(COLOR).setTitle("🧩 اشتراكاتك").setFooter({ text: "Norv Store • اختر اشتراكاً من القائمة للتحكم فيه" });
    if (!subs.length) return { embeds: [e.setDescription("ما عندك اشتراكات للحين.\nاشتر من المتجر داخل التكت 🛒 وراح يظهر اشتراكك هنا بعد التسليم.")], components: [] };
    e.setDescription(subs.slice(0, 25).map(line).join("\n"));
    const menu = new StringSelectMenuBuilder().setCustomId("sb:pick").setPlaceholder("اختر اشتراكاً للتحكم فيه")
        .addOptions(subs.slice(0, 25).map(s => ({ label: s.name.slice(0, 100), value: String(s.id), emoji: s.emoji || undefined, description: `${Subs.TXT[Subs.state(s)]}`.slice(0, 100) })));
    return { embeds: [e], components: [new ActionRowBuilder().addComponents(menu)] };
}
function detailView(s) {
    const st = Subs.state(s), closed = s.status === "cancelled";
    const e = new EmbedBuilder().setColor(st === "expired" ? 0xef476f : st === "soon" ? 0xffa94d : COLOR).setTitle(`${s.emoji} ${s.name}`).addFields(
        { name: "الحالة", value: `${Subs.ICON[st]} ${Subs.TXT[st]}`, inline: true },
        { name: closed ? "انتهى بتاريخ" : Subs.left(s) <= 0 ? "انتهى" : "ينتهي", value: `<t:${Subs.ts(s.expires)}:F>\n<t:${Subs.ts(s.expires)}:R>`, inline: true },
        { name: "بدأ", value: `<t:${Subs.ts(s.start)}:D>`, inline: true },
        { name: "🔔 التذكير في الخاص", value: s.reminders ? "مفعّل" : "متوقف", inline: true },
        { name: "🔄 طلب التجديد", value: s.renewReq ? `أُرسل <t:${Subs.ts(s.renewReq)}:R>` : "ما أُرسل", inline: true }
    ).setFooter({ text: `اشتراك #${s.id} • Norv Store` });
    if (s.orderId) e.addFields({ name: "الطلب", value: `#${s.orderId}`, inline: true });
    const Inst = require("../../instances/manager"), bot = s.instanceId && Inst.get(s.instanceId), bv = bot && Inst.view(bot);
    if (bv) e.addFields({ name: "🤖 حالة البوت", value: `${({ online: "🟢 شغّال", starting: "🟡 يبدأ", stopped: "⚪ مطفي", error: "🔴 فيه خطأ" })[bv.state] || bv.state}${bv.suspended ? " • ⛔ معلّق (الاشتراك منتهي)" : ""}${bv.dashboard ? "\n🖥️ عنده لوحة تحكم" : ""}`, inline: true });
    const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`sb:renew:${s.id}`).setLabel("طلب تجديد").setEmoji(em("upgrade", "🔄")).setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId(`sb:rem:${s.id}`).setLabel(s.reminders ? "إيقاف التذكير" : "تفعيل التذكير").setEmoji(em("call", "🔔")).setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId(`sb:cancel:${s.id}`).setLabel("إلغاء الاشتراك").setEmoji(em("reject", "✖️")).setStyle(ButtonStyle.Secondary).setDisabled(closed),
        new ButtonBuilder().setCustomId("sb:back").setLabel("رجوع").setEmoji(em("transfer", "↩️")).setStyle(ButtonStyle.Secondary)
    );
    const rows = [row];
    if (bv) rows.push(new ActionRowBuilder().addComponents(
        ...(bv.dashboard ? [new ButtonBuilder().setCustomId(`sb:dash:${s.id}`).setLabel("لوحة البوت").setEmoji(em("panel", "🖥️")).setStyle(ButtonStyle.Secondary)] : []),
        new ButtonBuilder().setCustomId(`sb:ires:${s.id}`).setLabel("إعادة تشغيل البوت").setEmoji(em("history", "🔄")).setStyle(ButtonStyle.Secondary).setDisabled(!!bv.suspended)));
    return { embeds: [e], components: rows };
}

async function staffNotice(guild, embed) {
    const id = St.cfg().logChannel, ch = id && guild.channels.cache.get(id); if (!ch) return;
    const role = Subs.cfg().pingRole;
    ch.send({ content: role ? `<@&${role}>` : undefined, embeds: [embed], allowedMentions: { roles: role ? [role] : [] } }).catch(() => {});
}

async function onInteraction(i) {
    const [, act, id] = String(i.customId).split(":");
    if (act === "open") return i.reply({ ...listView(i.user.id), flags: EPH });
    if (act === "back") return i.update(listView(i.user.id));
    const pick = act === "pick" ? Subs.get(i.values[0]) : Subs.get(id);
    if (!pick || pick.userId !== i.user.id) return i.reply({ content: "❌ هذا مب اشتراكك أو انحذف.", flags: EPH });
    if (act === "pick") return i.update(detailView(pick));
    if (act === "dash" || act === "ires") {
        const Inst = require("../../instances/manager"), ev = require("./instances"), bot = pick.instanceId && Inst.get(pick.instanceId);
        if (!bot) return i.reply({ content: "البوت مب موجود", flags: EPH });
        if (act === "ires") {
            if (bot.suspended) return i.reply({ content: "⛔ البوت معلّق، جدّد الاشتراك أول", flags: EPH });
            await i.deferReply({ flags: EPH }); await Inst.restart(bot.id).catch(e => i.editReply("❌ " + e.message)); return i.editReply("🔄 انعاد تشغيل البوت");
        }
        if (!bot.dashboard) return i.reply({ content: "هذا البوت ما عنده لوحة تحكم", flags: EPH });
        const url = ev.dashLink(bot);
        return i.reply({ content: `🖥️ **لوحة بوتك**\n${ev.base() ? url : "الرابط: " + url.replace(/^\/\//, "/") + "\n(الإدارة لازم تحط PUBLIC_URL)"}\n🔑 كلمة السر: \`${bot.dashPass}\`\n-# لا تعطي الرابط ولا كلمة السر لأحد`, flags: EPH });
    }
    if (act === "rem") { const s = Subs.update(pick.id, x => { x.reminders = !x.reminders; }); return i.update(detailView(s)); }
    if (act === "renew") {
        if (pick.renewReq && Date.now() - pick.renewReq < 6 * 3600e3) return i.reply({ content: "⏳ أرسلت طلب تجديد قبل شوي، الإدارة بتتواصل معك.", flags: EPH });
        const s = Subs.update(pick.id, x => { x.renewReq = Date.now(); });
        staffNotice(i.guild, new EmbedBuilder().setColor(0x06d6a0).setTitle(`🔄 طلب تجديد — اشتراك #${s.id}`).setDescription(`${i.user} يطلب تجديد **${s.name}**\nينتهي <t:${Subs.ts(s.expires)}:R>\nافتح له تكت أو مدّد من الداشبورد ← الاشتراكات.`));
        return i.update(detailView(s));
    }
    if (act === "cancel") {
        const s = Subs.update(pick.id, x => { x.status = "cancelled"; });
        staffNotice(i.guild, new EmbedBuilder().setColor(0xef476f).setTitle(`✖️ إلغاء اشتراك #${s.id}`).setDescription(`${i.user} ألغى اشتراك **${s.name}**`));
        return i.update(detailView(s));
    }
}
client.on("interactionCreate", async i => {
    try {
        if (!i.guild || !(i.isButton() || i.isStringSelectMenu())) return;
        if (!String(i.customId || "").startsWith("sb:")) return;
        await onInteraction(i);
    } catch (e) {
        console.error("[SUBS]", e);
        const m = { content: "⚠️ صار خطأ، حاول مرة ثانية", flags: EPH };
        (i.replied || i.deferred ? i.followUp(m) : i.reply(m)).catch(() => {});
    }
});

// تذكير تلقائي في الخاص: قبل الانتهاء بـ N أيام، وعند الانتهاء
async function remindTick() {
    if (!client.isReady()) return;
    const days = [...Subs.cfg().remindDays].map(Number).sort((a, b) => b - a), now = Date.now();
    for (const s of Subs.all()) {
        if (!s.reminders || s.status !== "active") continue;
        const left = s.expires - now;
        // stage: 0 = لا شيء، k = تم تذكير أول k من days، days.length+1 = تم تنبيه الانتهاء
        let want = 0; days.forEach((d, k) => { if (left <= d * Subs.DAY) want = k + 1; }); if (left <= 0) want = days.length + 1;
        if (want > (s.stage || 0)) {
            Subs.update(s.id, x => { x.stage = want; });
            const msg = left <= 0 ? `🔴 انتهى اشتراكك **${s.name}**. اطلب التجديد من لوحة «اشتراكاتي» أو افتح تكت.` : `🟠 اشتراكك **${s.name}** ينتهي <t:${Subs.ts(s.expires)}:R>. جدّده من لوحة «اشتراكاتي» 🧩`;
            client.users.fetch(s.userId).then(u => u.send(msg)).catch(() => {});
        }
    }
}
setInterval(() => remindTick().catch(() => {}), 30 * 60 * 1000);
setTimeout(() => remindTick().catch(() => {}), 60 * 1000);

module.exports = { sendPanel, panelPayload };
