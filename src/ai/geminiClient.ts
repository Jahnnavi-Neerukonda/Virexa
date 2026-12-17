import { auth } from '../config/firebase';

const SERVER_GEMINI_MODEL = 'gemini-4-hydrogen';

function resolveGeminiProxyUrl(): string {
  const explicitUrl = (import.meta.env.VITE_GEMINI_PROXY_URL || '').trim();
  if (explicitUrl) return explicitUrl;

  const projectId = (import.meta.env.VITE_FIREBASE_PROJECT_ID || 'virexa-health').trim();
  return `https://us-central1-${projectId}.cloudfunctions.net/virexaGeminiProxy`;
}

/**
 * Returns the server-enforced Gemini model identifier for UI status display.
 * Server model selection cannot be overridden from the browser.
 */
export function getGeminiModelName(): string {
  return SERVER_GEMINI_MODEL;
}

/**
 * Human-friendly label for UI status pills.
 */
export function getGeminiModelDisplayName(): string {
  return 'Gemini 4 Hydrogen';
}

/**
 * Checks whether the current user is authenticated with Firebase Auth
 * and therefore authorized to call the server-side Gemini Cloud Function.
 * Demo Mode users do not have a Firebase ID token and return false.
 */
export function isGeminiAvailable(): boolean {
  return Boolean(auth?.currentUser);
}

async function callGeminiProxy(payload: Record<string, any>): Promise<string> {
  const currentUser = auth?.currentUser;
  if (!currentUser) {
    throw new Error(
      'Firebase sign-in is required for live Gemini AI processing. Sign in with Google to use AI extraction and reasoning.'
    );
  }

  const idToken = await currentUser.getIdToken();
  const endpoint = resolveGeminiProxyUrl();

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`
    },
    body: JSON.stringify(payload)
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data?.error || `Gemini proxy request failed (HTTP ${response.status}).`);
  }

  if (typeof data?.text !== 'string') {
    throw new Error('Invalid response received from Gemini Cloud Function.');
  }

  return data.text;
}

/**
 * Single Point of Entry for Gemini AI Invocations via Firebase Cloud Functions.
 * Never exposes any API key in frontend code or lets browser requests choose arbitrary models.
 *
 * @param prompt String prompt or Multimodal parts array
 * @param jsonMode If true, enforces application/json response MIME type
 * @returns Raw generated string text from Gemini
 */
export async function executeGeminiPrompt(
  prompt: string | Array<any>,
  jsonMode: boolean = false
): Promise<string> {
  if (typeof prompt === 'string') {
    return callGeminiProxy({
      action: 'prompt',
      prompt,
      jsonMode
    });
  }

  if (Array.isArray(prompt)) {
    return callGeminiProxy({
      action: 'prompt',
      parts: prompt,
      jsonMode
    });
  }

  throw new Error('Invalid prompt format.');
}

/**
 * Server-verified medical document intake proxy call.
 * Supports reading user-owned files directly from Firebase Storage via storagePath.
 */
export async function executeMedicalIntakeProxy(params: {
  prompt: string;
  fileName?: string;
  storagePath?: string;
  mimeType?: string;
  textContent?: string;
  inlineData?: { data: string; mimeType: string };
}): Promise<string> {
  return callGeminiProxy({
    action: 'intake',
    jsonMode: true,
    ...params
  });
}

/**
 * Server-side USDA FoodData Central + clinical nutrition guideline lookup.
 * Requires Firebase Auth token; never exposes external API keys to frontend.
 */
export async function executeNutritionLookupProxy(params: {
  foodQuery?: string;
  conditions?: string[];
  allergies?: string[];
}): Promise<{ usda: any; guidelines: Array<{ sourceName: string; url?: string; guidance: string }> }> {
  const currentUser = auth?.currentUser;
  if (!currentUser) {
    return { usda: null, guidelines: [] };
  }

  const idToken = await currentUser.getIdToken();
  const endpoint = resolveGeminiProxyUrl();

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`
    },
    body: JSON.stringify({
      action: 'nutritionLookup',
      foodQuery: params.foodQuery || '',
      conditions: params.conditions || [],
      allergies: params.allergies || []
    })
  });

  if (!response.ok) {
    return { usda: null, guidelines: [] };
  }
  const data = await response.json().catch(() => ({}));
  return {
    usda: data?.usda || null,
    guidelines: Array.isArray(data?.guidelines) ? data.guidelines : []
  };
}
