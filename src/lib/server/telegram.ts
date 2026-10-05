// Telegram channel posting (free Bot API). Needs secret TELEGRAM_BOT_TOKEN and the bot added as channel admin.
export async function sendTelegram(token: string, chat: string, html: string) {
  const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chat_id: chat, text: html.slice(0, 4096), parse_mode: 'HTML' }),
  });
  const j = (await r.json().catch(() => ({}))) as { ok?: boolean; description?: string };
  if (!j.ok) throw new Error(`Telegram: ${j.description || `HTTP ${r.status}`}`);
}

export const validChat = (c?: string) => !!c && /^(@\w{4,}|-?\d{5,})$/.test(c);
