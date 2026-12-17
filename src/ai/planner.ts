import { WorkflowPlanResult, WorkflowType } from './types';
import { executeGeminiPrompt, isGeminiAvailable } from './geminiClient';

const VALID_WORKFLOWS = new Set<WorkflowType>([
  'UploadMedicalRecord',
  'AskMedicalQuestion',
  'FoodGuidance',
  'ReconcileMedications',
  'UpdateProfile',
  'GenerateReminder',
  'RetrieveHistory',
  'CompareReports'
]);

const PLANNER_SYSTEM_PROMPT = `You are the Virexa Agentic AI Planner.
Your SOLE TASK is to analyze a user request and determine the exact workflow to execute.
DO NOT answer the user's question.
DO NOT provide medical advice.
ONLY output a JSON object adhering to this schema:

{
  "workflow": "UploadMedicalRecord" | "AskMedicalQuestion" | "FoodGuidance" | "ReconcileMedications" | "UpdateProfile" | "GenerateReminder" | "RetrieveHistory" | "CompareReports",
  "confidence": 0.95,
  "parameters": {
    "foodItem": "optional food/drink name if FoodGuidance",
    "reminderTitle": "optional explicit reminder title if requested",
    "dueDate": "optional YYYY-MM-DD if explicitly stated by user",
    "dueTime": "optional HH:MM if explicitly stated by user"
  },
  "reasoning": "Explanation of workflow decision"
}

ROUTING GUIDE:
- FoodGuidance: Questions about eating/drinking a food, whether a food suits their health conditions, foods beneficial/to moderate for a condition, or dietary restrictions in their reports. (Also route meal-plan/calorie requests here so FoodGuidance enforces scope.)
- ReconcileMedications: Checking prescriptions for duplicate medicines, active ingredient overlap, conflicting dosages/frequencies, drug interactions, or a doctor/pharmacist medication review.
- AskMedicalQuestion: Lab results, medical terms, general medication purposes, symptoms/general medical info, allergies (non-food or general).
- CompareReports: Comparing two reports or consultations.
- GenerateReminder: Scheduling or setting medication/appointment reminders.
- UploadMedicalRecord / UpdateProfile / RetrieveHistory: Explicit upload, profile edit, or timeline history requests.`;

/**
 * AI Planner - Analyzes request and decides workflow without answering the user.
 */
export async function planUserRequest(
  userRequest: string, 
  context?: Record<string, any>
): Promise<WorkflowPlanResult> {
  if (!userRequest || typeof userRequest !== 'string' || !userRequest.trim()) {
    return createPlannerFallback('', 'Invalid or empty request input.');
  }

  if (isGeminiAvailable()) {
    try {
      const prompt = `${PLANNER_SYSTEM_PROMPT}\n\nContext: ${context ? JSON.stringify(context) : 'None'}\nUser Request: "${userRequest}"`;
      const rawText = await executeGeminiPrompt(prompt, true);
      const parsed = JSON.parse(rawText.replace(/```json|```/g, '').trim());

      if (parsed && VALID_WORKFLOWS.has(parsed.workflow)) {
        return {
          workflow: parsed.workflow,
          confidence: typeof parsed.confidence === 'number' ? parsed.confidence : 0.85,
          parameters: parsed.parameters && typeof parsed.parameters === 'object' ? parsed.parameters : {},
          reasoning: parsed.reasoning || `Classified workflow as ${parsed.workflow}.`
        };
      }
    } catch (err) {
      console.warn('[planner] Gemini call failed, using rule fallback:', err);
    }
  }

  return createPlannerFallback(userRequest);
}

export function isFoodGuidanceIntent(userRequest: string): boolean {
  const lower = (userRequest || '').toLowerCase();
  if (!lower.trim()) return false;

  const isLabQueryWithoutEating =
    /\b(lab|report|panel|test|result|level|reading|mg\/dl|mmol\/l|a1c|hba1c|blood\s+sugar|fasting\s+glucose|serum\s+sodium)\b/i.test(lower) &&
    !/\b(eat|eating|drink|drinking|consume|food|foods|fruit|fruits|vegetable|vegetables|snack|meal|diet|dietary|can\s+i\s+have)\b/i.test(lower);

  if (isLabQueryWithoutEating) {
    return false;
  }

  const foodKeywords = [
    /\b(eat|eating|drink|drinking|consume|food|foods|fruit|fruits|vegetable|vegetables|snack|snacks|meal|meals|diet|dietary|nutrition|breakfast|lunch|dinner|calorie|calories|macros|weight\s*loss)\b/i,
    /\b(mango|rice|banana|apple|orange|grapes|watermelon|sweets|coffee|tea|milk|dairy|bread|oats|eggs|fish|chicken|meat|nuts|peanut|shellfish|grapefruit|spinach|pickles|chips)\b/i,
    /\b(high[-\s]?sodium|high[-\s]?potassium|potassium[-\s]?rich|low[-\s]?sodium)\s+(food|foods|diet|snack|snacks)\b/i,
    /\bdietary\s+restriction/i
  ];
  return foodKeywords.some(re => re.test(lower));
}

function createPlannerFallback(userRequest: string, reasonOverride?: string): WorkflowPlanResult {
  const lower = (userRequest || '').toLowerCase();

  let workflow: WorkflowType = 'AskMedicalQuestion';
  let reasoning = reasonOverride || 'Routed to AskMedicalQuestion for health record Q&A.';

  if (
    /\b(reconcil\w*|duplicat\w*|overlap\w*|conflict\w*|interaction\w*|combin\w*|safety\s+review|review\s+my\s+med\w*)\b/i.test(lower) &&
    /\b(med\w*|drug\w*|pill\w*|tablet\w*|prescription\w*|prescrib\w*)\b/i.test(lower)
  ) {
    workflow = 'ReconcileMedications';
    reasoning = 'Detected medication reconciliation and safety review request.';
  } else if (lower.includes('compare') || lower.includes('versus') || /\bvs\b/.test(lower) || lower.includes('difference between')) {
    workflow = 'CompareReports';
    reasoning = 'Detected comparison request between medical reports.';
  } else if (lower.includes('remind') || lower.includes('reminder') || lower.includes('alarm') || lower.includes('schedule a')) {
    workflow = 'GenerateReminder';
    reasoning = 'Detected request to create or manage a reminder.';
  } else if (isFoodGuidanceIntent(userRequest)) {
    workflow = 'FoodGuidance';
    reasoning = 'Detected condition-aware food guidance or dietary restriction question.';
  } else if (lower.includes('upload') || lower.includes('attach') || lower.includes('scan a') || lower.includes('add a report')) {
    workflow = 'UploadMedicalRecord';
    reasoning = 'Detected medical document upload intent.';
  } else if (lower.includes('update profile') || lower.includes('edit profile') || lower.includes('emergency contact')) {
    workflow = 'UpdateProfile';
    reasoning = 'Detected profile update intent.';
  } else if (lower.includes('timeline') || lower.includes('medical history') || lower.includes('past visits')) {
    workflow = 'RetrieveHistory';
    reasoning = 'Detected medical history retrieval intent.';
  }

  return {
    workflow,
    confidence: 0.9,
    parameters: { query: userRequest },
    reasoning
  };
}
