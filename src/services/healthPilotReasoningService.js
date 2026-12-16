import { buildPatientContext, executeReasoning } from '../ai';

/**
 * Retrieve patient context via modular AI Context Builder.
 */
export async function retrievePatientContext(userId) {
  return await buildPatientContext(userId);
}

/**
 * Execute Ask HealthPilot reasoning workflow via modular AI Reasoning Module.
 */
export async function queryHealthPilotWithReasoning(userId, userQuestion) {
  const context = await buildPatientContext(userId);
  const reasoningResult = await executeReasoning(userQuestion, context);
  return reasoningResult.answer;
}

export default {
  queryHealthPilotWithReasoning,
  retrievePatientContext
};
