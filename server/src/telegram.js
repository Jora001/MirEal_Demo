// Telegram alerts (for the red level). Enabled with environment variables:
//   TELEGRAM_BOT_TOKEN — the token from @BotFather
//   TELEGRAM_CHAT_ID   — the operator/crew chat ID
const TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const CHAT = process.env.TELEGRAM_CHAT_ID;

async function send(text) {
  if (!TOKEN || !CHAT) return false;
  try {
    const res = await fetch(`https://api.telegram.org/bot${TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: CHAT, text }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      console.warn(`Telegram: HTTP ${res.status}`);
      return false;
    }
    return true;
  } catch (e) {
    console.warn('Telegram:', e.message);
    return false;
  }
}

module.exports = { send, enabled: () => Boolean(TOKEN && CHAT) };
