import { callGroq } from './groq.js';

const BLOCKED_WORDS = [
  'fuck',
  'shit',
  'bitch',
  'asshole',
  'bastard',
  'dick',
  'cunt',
  'whore',
  'slut',
  'idiot',
  'moron',
  'retard',
  'kill yourself',
  'kys',
  'nigger',
  'faggot',
];

export function checkWordList(text) {
  const lower = text.toLowerCase();
  for (const word of BLOCKED_WORDS) {
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`\\b${escaped}\\b`, 'i');
    if (regex.test(lower)) {
      return false;
    }
  }
  return true;
}

export async function moderateChatText(text) {
  if (!checkWordList(text)) {
    return { allowed: false, reason: 'Blocked by word filter' };
  }

  try {
    const verdict = await callGroq(
      [
        {
          role: 'system',
          content:
            'You are a chat moderator for a live cricket fan chat. Reply with ONLY one word: ALLOW or BLOCK. Block hate speech, slurs, harassment, threats, or severe profanity. Allow normal sports banter and excitement.',
        },
        {
          role: 'user',
          content: text,
        },
      ],
      { temperature: 0, maxTokens: 5 }
    );

    if (verdict && verdict.toUpperCase().includes('BLOCK')) {
      return { allowed: false, reason: 'Blocked by AI moderation' };
    }
  } catch {
    // Fallback to word-list result already checked above
  }

  return { allowed: true };
}
