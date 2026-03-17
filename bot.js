const https = require('https');

const BOT_TOKEN = '8263665043:AAEDKjCUSbA984toYmxPejSUGg-zHeUI8Uc';
const GROQ_KEY = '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';
const PORT = process.env.PORT || 3000;

// ── HTTP Helper ────────────────────────────────────────
function httpPost(hostname, path, data) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify(data);
    const req = https.request({
      hostname, path,
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) }
    }, res => {
      let d = '';
      res.on('data', c => d += c);
      res.on('end', () => { try { resolve(JSON.parse(d)); } catch(e) { resolve(d); } });
    });
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

// ── Telegram ───────────────────────────────────────────
function sendMessage(chatId, text, extra = {}) {
  return httpPost('api.telegram.org', `/bot${BOT_TOKEN}/sendMessage`, {
    chat_id: chatId,
    text,
    parse_mode: 'Markdown',
    ...extra
  });
}

function sendTyping(chatId) {
  return httpPost('api.telegram.org', `/bot${BOT_TOKEN}/sendChatAction`, {
    chat_id: chatId,
    action: 'typing'
  });
}

// ── Groq ───────────────────────────────────────────────
async function groqCall(messages, maxTokens = 1200) {
  const res = await httpPost('api.groq.com', '/openai/v1/chat/completions', {
    model: 'llama3-8b-8192',
    messages,
    temperature: 0.75,
    max_tokens: maxTokens
  });
  if (res.error) throw new Error(res.error.message);
  return res.choices[0].message.content.trim();
}

// ── User State ─────────────────────────────────────────
const userState = {};

function getState(chatId) {
  if (!userState[chatId]) {
    userState[chatId] = { step: 'idle', platform: 'Threads', goal: 'Go Viral' };
  }
  return userState[chatId];
}

// ── Analyze Content ────────────────────────────────────
async function analyzeContent(chatId, content, platform, goal) {
  await sendTyping(chatId);

  const prompt = `You are an elite viral content strategist. Analyze this ${platform} content.
Goal: ${goal}
Content: "${content}"

Return ONLY valid JSON:
{
  "viralScore": 72,
  "verdict": "Needs Work",
  "hookScore": 65,
  "emotionScore": 70,
  "ctaScore": 50,
  "problems": [
    "Problem 1 — specific explanation",
    "Problem 2 — specific explanation",
    "Problem 3 — specific explanation"
  ],
  "aiRewrite": "Complete rewritten version optimized for virality",
  "bestHook": "The single best hook for this content",
  "moneyIdea": "Best way to monetize this content"
}`;

  try {
    const raw = await groqCall([{ role: 'user', content: prompt }]);
    const clean = raw.replace(/```json|```/g, '').trim();
    const r = JSON.parse(clean);

    const scoreEmoji = r.viralScore >= 75 ? '🟢' : r.viralScore >= 50 ? '🟡' : '🔴';
    const msg = `${scoreEmoji} *VIRAL SCORE: ${r.viralScore}/100 — ${r.verdict}*

📊 *Breakdown:*
• Hook: ${r.hookScore}/100
• Emotion: ${r.emotionScore}/100
• CTA: ${r.ctaScore}/100

⚠️ *Problems Found:*
${(r.problems || []).map(p => `• ${p}`).join('\n')}

✨ *AI Rewritten Version:*
_${r.aiRewrite}_

🎯 *Best Hook:*
_${r.bestHook}_

💰 *Money Idea:*
${r.moneyIdea}

---
_Type /analyze to analyze new content_
_Type /ask + your question to chat with your Viral Coach_`;

    await sendMessage(chatId, msg);

    // Save last result for chat
    userState[chatId].lastResult = r;
    userState[chatId].lastContent = content;

  } catch(e) {
    await sendMessage(chatId, '⚠️ Analysis failed. Please try again.\n\nType /analyze to retry.');
  }
}

// ── Handle Messages ────────────────────────────────────
async function handleMessage(msg) {
  const chatId = msg.chat.id;
  const text = (msg.text || '').trim();
  const state = getState(chatId);

  // /start
  if (text === '/start') {
    state.step = 'idle';
    await sendMessage(chatId,
      `◈ *Welcome to Viral Intelligence AI*

I analyze your content and tell you *exactly* why it's not going viral — then I rewrite it for you.

*What I can do:*
• Score your content out of 100
• Find your exact mistakes
• Rewrite your content for virality
• Give you viral hook options
• Show you how to monetize

*Commands:*
/analyze — Analyze your content
/trends — Get trending content ideas
/ask — Ask your viral coach
/help — Show all commands

_Ready? Type /analyze to start_ 🚀`
    );
    return;
  }

  // /help
  if (text === '/help') {
    await sendMessage(chatId,
      `*Commands:*

/analyze — Analyze your content for virality
/trends — Get trending content ideas for your niche
/ask [question] — Chat with your Viral Coach
/platform — Change your platform (default: Threads)
/start — Back to main menu`
    );
    return;
  }

  // /platform
  if (text === '/platform') {
    state.step = 'choosePlatform';
    await sendMessage(chatId,
      `*Choose your platform:*\n\nReply with a number:\n1. TikTok\n2. Instagram\n3. Threads\n4. YouTube\n5. Twitter/X\n6. LinkedIn`
    );
    return;
  }

  // Handle platform choice
  if (state.step === 'choosePlatform') {
    const platforms = ['TikTok','Instagram','Threads','YouTube','Twitter/X','LinkedIn'];
    const choice = parseInt(text) - 1;
    if (choice >= 0 && choice < platforms.length) {
      state.platform = platforms[choice];
      state.step = 'idle';
      await sendMessage(chatId, `✅ Platform set to *${state.platform}*\n\nType /analyze to analyze your content.`);
    } else {
      await sendMessage(chatId, 'Please reply with a number between 1 and 6.');
    }
    return;
  }

  // /analyze
  if (text === '/analyze') {
    state.step = 'waitingContent';
    await sendMessage(chatId,
      `📝 *Paste your content below*\n\nSend me your:\n• Caption\n• Script\n• Post text\n• Video hook\n\n_Current platform: ${state.platform}_\n_Type /platform to change it_`
    );
    return;
  }

  // Waiting for content
  if (state.step === 'waitingContent') {
    if (text.length < 10) {
      await sendMessage(chatId, '⚠️ Content too short. Please paste your full content.');
      return;
    }
    state.step = 'idle';
    await sendMessage(chatId, `⏳ Analyzing your ${state.platform} content...\n\n_This takes 5-10 seconds_`);
    await analyzeContent(chatId, text, state.platform, state.goal);
    return;
  }

  // /trends
  if (text.startsWith('/trends')) {
    state.step = 'waitingNiche';
    await sendMessage(chatId, `🔥 *What's your niche?*\n\nReply with your niche.\n\nExample: _digital products_, _fitness_, _finance_, _cooking_`);
    return;
  }

  // Waiting for niche
  if (state.step === 'waitingNiche') {
    state.step = 'idle';
    const niche = text;
    await sendMessage(chatId, `⏳ Finding trending opportunities for *${niche}* on ${state.platform}...`);
    await sendTyping(chatId);

    const prompt = `Give 5 hot content opportunities for ${state.platform} in the "${niche}" niche right now. Return ONLY JSON:
{"opportunities": [{"title": "...", "why": "...", "hook": "..."}]}`;

    try {
      const raw = await groqCall([{role:'user',content:prompt}], 800);
      const clean = raw.replace(/```json|```/g,'').trim();
      const data = JSON.parse(clean);
      const opps = data.opportunities || [];
      let msg = `🔥 *Top ${opps.length} Opportunities for ${niche} on ${state.platform}:*\n\n`;
      opps.forEach((o, i) => {
        msg += `*${i+1}. ${o.title}*\n_Why it works:_ ${o.why}\n_Hook to use:_ "${o.hook}"\n\n`;
      });
      msg += `_Type /analyze to analyze your content_`;
      await sendMessage(chatId, msg);
    } catch(e) {
      await sendMessage(chatId, '⚠️ Error loading trends. Type /trends to retry.');
    }
    return;
  }

  // /ask
  if (text.startsWith('/ask ')) {
    const question = text.replace('/ask ', '').trim();
    if (!question) {
      await sendMessage(chatId, 'Usage: /ask [your question]\n\nExample: /ask How do I improve my hook?');
      return;
    }
    await sendTyping(chatId);

    const r = state.lastResult || {};
    const system = `You are an elite viral content coach. 
Last analyzed content score: ${r.viralScore || 'N/A'}/100
Main problems: ${(r.problems||[]).join(' | ')}
Platform: ${state.platform}

Answer in max 100 words. Be specific and actionable. Use bullet points for lists.`;

    try {
      const reply = await groqCall([
        {role:'system', content:system},
        {role:'user', content:question}
      ], 300);
      await sendMessage(chatId, reply);
    } catch(e) {
      await sendMessage(chatId, '⚠️ Error. Try again.');
    }
    return;
  }

  // Default — if they just send text without command
  if (text.length > 20 && state.step === 'idle') {
    state.step = 'idle';
    await sendMessage(chatId,
      `Did you want me to analyze this content?\n\nType /analyze then paste your content, or just reply *yes* to analyze what you sent.`
    );
    state.pendingContent = text;
    state.step = 'confirmAnalyze';
    return;
  }

  if (state.step === 'confirmAnalyze' && (text.toLowerCase() === 'yes' || text.toLowerCase() === 'oui')) {
    state.step = 'idle';
    const content = state.pendingContent;
    state.pendingContent = null;
    await sendMessage(chatId, `⏳ Analyzing your ${state.platform} content...`);
    await analyzeContent(chatId, content, state.platform, state.goal);
    return;
  }

  // Fallback
  await sendMessage(chatId,
    `I didn't understand that. Here's what I can do:\n\n/analyze — Analyze your content\n/trends — Get trending ideas\n/ask [question] — Ask your viral coach\n/help — All commands`
  );
}

// ── HTTP Server ────────────────────────────────────────
const http = require('http');

const server = http.createServer((req, res) => {
  if (req.method === 'POST' && req.url === '/webhook') {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', async () => {
      try {
        const update = JSON.parse(body);
        if (update.message) {
          await handleMessage(update.message);
        }
      } catch(e) {
        console.error('Error:', e.message);
      }
      res.writeHead(200);
      res.end('OK');
    });
  } else {
    res.writeHead(200);
    res.end('Viral Intelligence Bot is running! 🚀');
  }
});

server.listen(PORT, () => {
  console.log(`Bot server running on port ${PORT}`);
});
