import { cleanAiOutput } from './core';
import type { TutorChat } from '../../types';

const aiTaskUrl = typeof window !== 'undefined' ? `${window.location.origin}/api/ai` : 'http://localhost:3000/api/ai';

// The server rejects more than 40 turns and requires the first one to be a user turn.
const MAX_TURNS = 40;

const APOLOGY = "I'm sorry, I encountered an error trying to respond. Please try again.";

// The server builds the tutor prompt from topic and language, so no prompt text lives here.
export const startChatSession = (
  topic: string,
  targetLanguage?: string
): TutorChat => (targetLanguage ? { topic, language: targetLanguage, history: [] } : { topic, history: [] });

const capTurns = (messages: TutorChat['history']): TutorChat['history'] => {
  if (messages.length <= MAX_TURNS) return messages;
  const kept = messages.slice(-MAX_TURNS);
  return kept[0].role === 'user' ? kept : kept.slice(1);
};

type TutorFrame = { type?: unknown; text?: unknown };

export const sendMessageToTutorStream = async (
    chat: TutorChat,
    message: string,
    onText: (fullText: string) => void
  ): Promise<void> => {

  try {
    const response = await fetch(aiTaskUrl, {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        task: 'tutor.chat',
        topic: chat.topic,
        ...(chat.language ? { language: chat.language } : {}),
        messages: capTurns([...chat.history, { role: 'user', content: message }]),
      }),
    });
    if (!response.ok || !response.body) {
      throw new Error(`tutor.chat failed with status ${response.status}`);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let reply = '';
    let lastSent = '';
    let finished = false;

    // The whole reply is cleaned each time because cleanAiOutput trims and can rewrite
    // earlier text once a closing token arrives (a "*" italic, a "--" split from its space).
    const emitCleaned = () => {
      const cleaned = cleanAiOutput(reply);
      if (cleaned === lastSent) return;
      lastSent = cleaned;
      onText(cleaned);
    };

    const handleFrame = (rawFrame: string) => {
      const data = rawFrame
        .split('\n')
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice(5).trimStart())
        .join('\n');
      if (!data) return;
      const parsed = JSON.parse(data) as TutorFrame;
      if (parsed.type === 'delta' && typeof parsed.text === 'string' && parsed.text) {
        reply += parsed.text;
        emitCleaned();
      } else if (parsed.type === 'done') {
        emitCleaned();
        finished = true;
      } else if (parsed.type === 'error') {
        throw new Error(`tutor.chat stream error: ${data}`);
      }
    };

    while (!finished) {
      const { value, done } = await reader.read();
      if (value) buffer += decoder.decode(value, { stream: true });
      let boundary = buffer.indexOf('\n\n');
      while (boundary !== -1 && !finished) {
        handleFrame(buffer.slice(0, boundary));
        buffer = buffer.slice(boundary + 2);
        boundary = buffer.indexOf('\n\n');
      }
      if (done) {
        buffer += decoder.decode();
        if (!finished && buffer.trim()) handleFrame(buffer);
        break;
      }
    }
    if (!finished) {
      throw new Error('tutor.chat stream ended without a done frame');
    }

    chat.history.push({ role: 'user', content: message }, { role: 'assistant', content: reply });
    const kept = capTurns(chat.history);
    chat.history.splice(0, chat.history.length - kept.length);
  } catch (error) {
    console.error("Error sending streaming message to tutor:", error);
    onText(APOLOGY);
  }
};
