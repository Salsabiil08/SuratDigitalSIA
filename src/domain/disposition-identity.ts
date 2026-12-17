interface DispositionIdentity {
  requester_id?: string | null;
  request_decision?: string | null;
  giver_id: string;
  recipient_id: string;
  archived_reason?: string | null;
  recipient?: { full_name?: string | null } | null;
  letter?: { recipient_user_id?: string | null; officialRecipient?: { full_name?: string | null } | null } | null;
}

export function dispositionIdentity(row: DispositionIdentity, viewerId: string) {
  const pending = !!row.requester_id && !row.request_decision;
  const task = !row.requester_id || row.request_decision === 'FOLLOW_UP';
  const officialRecipient = row.letter?.recipient_user_id;
  return {
    pending,
    task,
    recipientName: (pending ? row.letter?.officialRecipient?.full_name : row.recipient?.full_name) || 'Belum tercatat',
    canDecide: pending && !row.archived_reason && officialRecipient === viewerId && row.giver_id === viewerId,
  };
}
