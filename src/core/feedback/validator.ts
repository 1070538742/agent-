import type { ActionResult, Feedback, FeedbackVerdict, FailureClass } from '../types.js';
import { classify } from './classifier.js';

export { classify };

export function validate(result: ActionResult): Feedback {
  if (!result.ok) return { verdict: 'ERROR', classification: 'unknown', evidence: result.error ?? '' };
  const verdict: FeedbackVerdict = result.exitCode === 0 ? 'PASS' : 'FAIL';
  const classification: FailureClass = verdict === 'PASS' ? 'unknown' : classify(result.content, result.exitCode);
  const evidence = result.content.slice(0, 400);
  return { verdict, classification, evidence };
}
