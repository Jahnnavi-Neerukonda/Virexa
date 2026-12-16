import { planUserRequest } from '../ai';

/**
 * Delegating Planner Facade - Calls modular Agentic AI Planner.
 */
export async function planWorkflow(naturalLanguageRequest, context = null) {
  return await planUserRequest(naturalLanguageRequest, context);
}

export default {
  planWorkflow
};
