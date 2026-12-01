// ═══════════════════════════════════════════════
//  Norv Store • تفعيل البوتات من الملفات
//  بعد الدفع ← زر «تفعيل» ← العميل يحط التوكن وايدي السيرفر ← يشتغل بوته ويتسجل كاشتراك
//  + مزامنة الاشتراك مع البوت: الاشتراك ينتهي = البوت ينطفي، يتجدد = يرجع يشتغل
// ═══════════════════════════════════════════════
const client = require("../index");
const EmV = require("../utils/void"), em = (key, fb) => EmV.btnEmoji(client.guilds.cache.get(process.env.GUILD_ID) || { id: "0" }, key) || fb;
const fs = require("fs");
const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, ModalBuilder, TextInputBuilder, TextInputStyle } = require("discord.js");
const Inst = require("../../instances/manager");
const St = require("../utils/store");
const Subs = require("../utils/subs");
const TS = require("../utils/ticketSystem");

const EPH = 64;
const base = () => String(process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || "").replace(/\/$/, "");
const dashLink = it => `${base()}/b/${it.id}?k=${it.dashKey}`;
const isStaff = (m, g) => TS.isStaff(m, TS.getConfig(g.id));

async function log(guild, embed) {
    const id = St.cfg().logChannel, ch = id && guild.channels.cache.get(id); if (ch) ch.send({ embeds: [embed] }).catch(() => {});
}

client.on("interactionCreate", async i => {
    try {
        if (!i.guild || !String(i.customId || "").startsWith("bi:") || !(i.isButton() || i.isModalSubmit())) return;
        const [, act, orderId, n] = i.customId.split(":");
        const o = St.getOrder(orderId);
        if (!o) return i.reply({ content: "الطلب مب موجود", flags: EPH });
        if (i.user.id !== o.userId && !isStaff(i.member, i.guild)) return i.reply({ content: "❌ هذا مب طلبك", flags: EPH });
        const idx = Number(n), item = o.items[idx];
        if (!item) return i.reply({ content: "المنتج مب موجود في الطلب", flags: EPH });

        if (act === "add" && i.isButton()) {
            if (!["paid", "delivered"].includes(o.status)) return i.reply({ content: "⏳ لازم تأكيد الدفع أول", flags: EPH });
            if (o.instances && o.instances[idx]) return i.reply({ content: "✅ هذا البوت مفعّل من قبل، شوفه من «اشتراكاتي»", flags: EPH });
            return i.showModal(new ModalBuilder().setCustomId(`bi:m:${o.id}:${idx}`).setTitle("تفعيل البوت").addComponents(
                new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("token").setLabel("توكن البوت").setStyle(TextInputStyle.Short).setRequired(true).setMinLength(50).setMaxLength(120)),
                new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("guild").setLabel("ايدي السيرفر").setStyle(TextInputStyle.Short).setRequired(true).setMinLength(15).setMaxLength(25))));
        }
        if (act === "m" && i.isModalSubmit()) {
            await i.deferReply({ flags: EPH });
            if (o.instances && o.instances[idx]) return i.editReply("✅ هذا البوت مفعّل من قبل");
            const p = St.products().find(x => String(x.id) === String(item.id));
            if (!p?.file || !fs.existsSync(St.filePath(p.file))) return i.editReply("❌ ملف البوت مب موجود، كلّم الإدارة");
            let it;
            try {
                const days = Math.round(Number(item.months || 0) * 30);
                it = await Inst.create({ name: p.botName || p.name, productId: p.id, orderId: o.id, userId: o.userId, guildId: i.fields.getTextInputValue("guild"), token: i.fields.getTextInputValue("token"), buffer: fs.readFileSync(St.filePath(p.file)), fileName: p.file.name, days });
                await Inst.start(it.id);
                const sub = Subs.add({ userId: o.userId, name: p.botName || p.name, emoji: item.emoji || "🤖", days: days || 3650, orderId: o.id, instanceId: it.id });
                o.instances = { ...(o.instances || {}), [idx]: it.id }; St.saveOrder(o);
                // نعطّل زر هذا المنتج في رسالة التفعيل
                const ch = i.channel, msg = o.activationMsg && await ch.messages.fetch(o.activationMsg).catch(() => null);
                if (msg) await msg.edit({ components: msg.components.map(r => ActionRowBuilder.from(r).setComponents(r.components.map(b => { const x = ButtonBuilder.from(b); return b.customId === `bi:add:${o.id}:${idx}` ? x.setDisabled(true) : x; }))) }).catch(() => {});
                const lines = [`✅ تم تفعيل **${it.name}** وهو يشتغل الحين 🚀`, `• اشتراكك ينتهي <t:${Subs.ts(sub.expires)}:R> وتشوفه من «اشتراكاتي»`];
                if (it.dashboard) lines.push("• بوتك فيه لوحة تحكم: افتحها من «اشتراكاتي» ← بوتك ← 🖥️ لوحة البوت");
                lines.push("• لو ما ظهر البوت أونلاين، تأكد من الـ Intents وإنه داخل السيرفر");
                await i.editReply(lines.join("\n"));
                log(i.guild, new EmbedBuilder().setColor(0x06d6a0).setTitle(`🤖 تفعيل بوت #${it.id}`).setDescription(`العميل <@${o.userId}>\nالمنتج: ${it.name}\nالسيرفر: \`${it.guildId}\`\nطلب #${o.id}`));
                await require("./store").checkComplete(i.guild, i.channel, o, o.paidBy).catch(() => {});
            } catch (e) {
                console.error("[instances] create:", e.message);
                return i.editReply(`❌ ما قدرت أفعّل البوت: ${String(e.message).slice(0, 300)}`);
            }
        }
    } catch (e) {
        console.error("[instances]", e);
        const m = { content: "⚠️ صار خطأ، حاول مرة ثانية", flags: EPH };
        (i.replied || i.deferred ? i.followUp(m) : i.reply(m)).catch(() => {});
    }
});

// مزامنة الاشتراك مع البوت: ينتهي → إطفاء وتعليق، يتجدد → تشغيل
async function sync() {
    for (const it of Inst.list()) {
        const sub = Subs.all().find(s => s.instanceId === it.id); if (!sub) continue;
        const dead = Subs.left(sub) <= 0 || sub.status === "cancelled";
        if (dead && !it.suspended) { await Inst.setSuspended(it.id, true); client.users.fetch(it.userId).then(u => u.send(`⛔ اشتراك بوتك **${it.name}** انتهى وتم إيقاف البوت. جدّد من «اشتراكاتي» وبيرجع يشتغل.`)).catch(() => {}); }
        else if (!dead && it.suspended) await Inst.setSuspended(it.id, false);
    }
}
setTimeout(() => { try { Inst.boot(); } catch (e) { console.error("[instances] boot:", e.message); } }, 4000);
setInterval(() => sync().catch(() => {}), 2 * 60 * 1000);

module.exports = { dashLink, base };
