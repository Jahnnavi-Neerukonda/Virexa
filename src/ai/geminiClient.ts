import { GoogleGenerativeAI } from '@google/generative-ai';

const apiKey = import.meta.env.VITE_GEMINI_API_KEY;
const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';
const configuredModel = (import.meta.env.VITE_GEMINI_MODEL || '').trim();
const activeModelName = configuredModel || DEFAULT_GEMINI_MODEL;

let genAI: GoogleGenerativeAI | null = null;

if (apiKey && apiKey !== 'your_gemini_api_key_here') {
  try {
    genAI = new GoogleGenerativeAI(apiKey);
  } catch (err) {
    console.warn('[geminiClient] Initialization notice:', err);
  }
}

/**
 * Returns the active Gemini model identifier configured via VITE_GEMINI_MODEL
 * or the supported default (gemini-2.5-flash).
 */
export function getGeminiModelName(): string {
  return activeModelName;
}

/**
 * Human-friendly label for UI status pills.
 */
export function getGeminiModelDisplayName(): string {
  return activeModelName
    .split('-')
    .map(part => (part ? part[0].toUpperCase() + part.slice(1) : part))
    .join(' ');
}

/**
 * Single Point of Entry for Gemini AI Invocations.
 * All sub-agents route prompts through this centralized runner.
 * 
 * @param prompt String prompt or Multimodal inline data array
 * @param jsonMode If true, enforces application/json response MIME type
 * @returns Raw generated string text from Gemini
 */
export async function executeGeminiPrompt(
  prompt: string | Array<any>, 
  jsonMode: boolean = false
): Promise<string> {
  if (!genAI) {
    throw new Error('Gemini API client is not configured. Check VITE_GEMINI_API_KEY in your .env file.');
  }

  const model = genAI.getGenerativeModel({
    model: activeModelName,
    generationConfig: jsonMode ? { responseMimeType: 'application/json' } : undefined
  });

  try {
    const result = await model.generateContent(prompt);
    const response = await result.response;
    return response.text();
  } catch (err: any) {
    const message = err?.message || String(err);
    throw new Error(`Gemini request failed (${activeModelName}): ${message}`);
  }
}

/**
 * Check whether Gemini API client is available.
 */
export function isGeminiAvailable(): boolean {
  return genAI !== null;
}
