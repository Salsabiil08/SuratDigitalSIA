/**
 * Classify actual disposition correspondence, not the identity of the letter drafter.
 * A request is a decision addressed to the official recipient. Once decided,
 * APPROVED/REJECTED is delivered to the official sender recorded as recipient_id.
 * FOLLOW_UP is a task addressed to its actual assignee.
 * A submitted result is correspondence in the reverse direction.
 */
export interface DispositionDelivery {
  requested: boolean;
  decision?: string | null;
  giverId: string;
  recipientId: string;
  decisionReceiverId?: string | null;
  canDecide: boolean;
  archived?: boolean;
  resultSentByViewer?: boolean;
  hasSubmittedResult?: boolean;
  completed?: boolean;
}
export function dispositionVisibility(d: DispositionDelivery, viewerId: string) {
  const decided = d.requested && !!d.decision;
  const task = !d.requested || d.decision === 'FOLLOW_UP';
  const pending = d.requested && !d.decision && !d.archived && d.canDecide && d.giverId === viewerId;
  return {
    pending,
    inbox: (task && d.recipientId === viewerId)
      || (decided && d.decision !== 'FOLLOW_UP' && (d.decisionReceiverId || d.recipientId) === viewerId)
      || (task && !!d.hasSubmittedResult && d.giverId === viewerId)
      || (d.requested && d.decision === 'FOLLOW_UP' && !!d.completed && d.decisionReceiverId === viewerId),
    outbox: (d.giverId === viewerId && (decided || !d.requested))
      || (task && !!d.resultSentByViewer),
  };
}
