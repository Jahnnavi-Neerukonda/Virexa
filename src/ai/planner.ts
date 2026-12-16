import { WorkflowPlanResult, WorkflowType } from './types';
import { executeGeminiPrompt, isGeminiAvailable } from './geminiClient';

const PLANNER_SYSTEM_PROMPT = `You are the Virexa Agentic AI Planner.
Your SOLE TASK is to analyze a user request and determine the exact workflow to execute.
DO NOT answer the user's question.
DO NOT provide medical advice.
ONLY output a JSON object adhering to this schema:

{
  "workflow": "UploadMedicalRecord" | "AskMedicalQuestion" | "UpdateProfile" | "GenerateReminder" | "RetrieveHistory" | "CompareReports",
  "confidence": 0.95,
  "parameters": {},
  "reasoning": "Explanation of workflow decision"
}`;

/**
 * AI Planner - Analyzes request and decides workflow without answering the user.
 */
export async function planUserRequest(
  userRequest: string, 
  context?: Record<string, any>
): Promise<WorkflowPlanResult> {
  if (!userRequest || typeof userRequest !== 'string') {
    return createPlannerFallback(userRequest, 'Invalid request input.');
  }

  if (isGeminiAvailable()) {
    try {
      const prompt = `${PLANNER_SYSTEM_PROMPT}\n\nContext: ${context ? JSON.stringify(context) : 'None'}\nUser Request: "${userRequest}"`;
      const rawText = await executeGeminiPrompt(prompt, true);
      const parsed = JSON.parse(rawText.replace(/```json|```/g, '').trim());

      if (parsed && parsed.workflow) {
        return parsed as WorkflowPlanResult;
      }
    } catch (err) {
      console.warn('[planner] Gemini call failed, using rule fallback:', err);
    }
  }

  return createPlannerFallback(userRequest);
}

function createPlannerFallback(userRequest: string, reasonOverride?: string): WorkflowPlanResult {
  const lower = (userRequest || '').toLowerCase();

  let workflow: WorkflowType = 'AskMedicalQuestion';
  let reasoning = reasonOverride || 'Defaulted to AskMedicalQuestion for health query.';

  if (lower.includes('compare') || lower.includes('versus') || lower.includes('vs')) {
    workflow = 'CompareReports';
    reasoning = 'Detected comparison request between lab reports.';
  } else if (lower.includes('remind') || lower.includes('reminder') || lower.includes('alarm')) {
    workflow = 'GenerateReminder';
    reasoning = 'Detected request to schedule a reminder.';
  } else if (lower.includes('upload') || lower.includes('attach') || lower.includes('scan') || lower.includes('file')) {
    workflow = 'UploadMedicalRecord';
    reasoning = 'Detected medical document upload intent.';
  } else if (lower.includes('profile') || lower.includes('emergency') || lower.includes('allergy')) {
    workflow = 'UpdateProfile';
    reasoning = 'Detected profile update intent.';
  } else if (lower.includes('history') || lower.includes('timeline') || lower.includes('past')) {
    workflow = 'RetrieveHistory';
    reasoning = 'Detected medical history retrieval intent.';
  }

  return {
    workflow,
    confidence: 0.95,
    parameters: { query: userRequest },
    reasoning
  };
}
