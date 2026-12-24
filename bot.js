const http = require("node:http");

const TOKEN = "9272795076:AAHQ3_WJHN9xx8_uFmKVgpoGyi81GLxIr8k";
const ADMIN = "5197311553";
const CARD = "5614 6816 2129 6221 D.F";

const PRODUCTS = {
  gold: { name: "🥇 Gold", price: 110, min: 15 },
  stars: { name: "⭐ Stars", price: 230, min: 100 }
};

const users = new Map();
const orders = new Map();

async function api(method, data = {}) {
  const r = await fetch(
    `https://api.telegram.org/bot${TOKEN}/${method}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data)
    }
  );
  const result = await r.json();
  if (!result.ok) throw new Error(method + " failed");
  return result.result;
}

const btn = (text, data) => ({
  text, callback_data: data
});

async function send(id, text, buttons) {
  const data = { chat_id: id, text };
  if (buttons) {
    data.reply_markup = { inline_keyboard: buttons };
  }
  return api("sendMessage", data);
}

const money = n => n.toLocaleString("en-US") + " so'm";

async function message(m) {
  if (m.chat.type !== "private") return;

  const id = String(m.from.id);
  const text = (m.text || "").trim();
  const s = users.get(id);

  if (text === "/start" || text === "/cancel") {
    users.delete(id);
    return send(id, "❄️ FREEZY SHOP\n\nMahsulotni tanlang:", [
      [btn("🥇 Gold", "gold")],
      [btn("⭐ Stars", "stars")]
    ]);
  }

  if (s?.step === "qty") {
    const p = PRODUCTS[s.product];
    const qty = Number(text);
    if (!/^\d+$/.test(text) || qty < p.min || qty > 100000) {
      return send(id, `❌ Miqdor ${p.min} dan 100000 gacha bo'lsin.`);
    }
    s.qty = qty;
    s.total = qty * p.price;
    s.step = "target";
    return send(id, `💰 Jami: ${money(s.total)}\n\n🎯 ID va nikni yozing:`);
  }

  if (s?.step === "target" && text) {
    s.target = text.slice(0, 100);
    s.step = "method";
    return send(id, "💳 To'lov usulini tanlang:", [
      [btn("Uzcard", "pay:uzcard")]
    ]);
  }

  if (s?.step === "receipt") {
    if (!m.photo && !m.document) {
      return send(id, "📸 Chekni rasm yoki fayl qilib yuboring.");
    }

    const order = String(m.chat.id) + "_" + m.message_id;
    await api("copyMessage", {
      chat_id: ADMIN,
      from_chat_id: id,
      message_id: m.message_id
    });

    orders.set(order, id);
    await send(ADMIN,
      `🧾 YANGI BUYURTMA\n\n` +
      `👤 ${m.from.first_name || ""}\n` +
      `📱 ${m.from.username ? "@" + m.from.username : "yo'q"}\n` +
      `🆔 ${id}\n` +
      `📦 ${PRODUCTS[s.product].name}\n` +
      `🔢 ${s.qty} dona\n` +
      `💰 ${money(s.total)}\n` +
      `💳 Uzcard\n🎯 ${s.target}`,
      [[btn("✅ Tasdiqlash", "ok:" + order),
        btn("❌ Rad etish", "no:" + order)]]
    );
    users.delete(id);
    return send(id, "✅ Chekingiz adminga yuborildi!");
  }

  return send(id, "Menyuni ochish uchun /start yozing.");
}

async function callback(c) {
  const id = String(c.from.id);
  const d = c.data || "";
  const s = users.get(id);

  await api("answerCallbackQuery", {
    callback_query_id: c.id
  });

  if (PRODUCTS[d]) {
    const p = PRODUCTS[d];
    users.set(id, { step: "qty", product: d });
    return send(id,
      `${p.name}\n💰 1 dona: ${money(p.price)}\n` +
      `📌 Minimum: ${p.min}\n\n🔢 Miqdorni yozing:`
    );
  }

  if (d === "pay:uzcard" && s?.step === "method") {
    s.step = "receipt";
    return send(id,
      `💳 UZCARD\n${CARD}\n` +
      `💰 Summa: ${money(s.total)}\n\n` +
      `📸 To'lovdan keyin chekni yuboring.`
    );
  }

  if (id !== ADMIN) return;
  if (!d.startsWith("ok:") && !d.startsWith("no:")) return;

  const [action, order] = d.split(":");
  const user = orders.get(order);
  if (!user) return send(ADMIN, "Buyurtma topilmadi.");

  await send(user, action === "ok"
    ? "✅ To'lovingiz tasdiqlandi!"
    : "❌ Chekingiz rad etildi."
  );

  orders.delete(order);
  await api("editMessageReplyMarkup", {
    chat_id: ADMIN,
    message_id: c.message.message_id,
    reply_markup: { inline_keyboard: [] }
  });
  await send(ADMIN, "Buyurtma ko'rib chiqildi.");
}

const wait = ms => new Promise(r => setTimeout(r, ms));

async function poll() {
  await api("deleteWebhook");
  let offset = 0;
  while (true) {
    try {
      const updates = await api("getUpdates", {
        offset, timeout: 30,
        allowed_updates: ["message", "callback_query"]
      });
      for (const u of updates) {
        offset = u.update_id + 1;
        try {
          if (u.message) await message(u.message);
          if (u.callback_query) await callback(u.callback_query);
        } catch {
          console.error("Update failed");
        }
      }
    } catch {
      console.error("Polling failed");
      await wait(5000);
    }
  }
}

http.createServer((req, res) => {
  res.writeHead(200);
  res.end("FREEZY SHOP");
}).listen(process.env.PORT || 3000, "0.0.0.0");

if (!TOKEN || !CARD) {
  console.error("TOKEN yoki CARD_UZCARD kiritilmagan");
} else {
  poll().catch(() => console.error("Bot ishga tushmadi"));
}
