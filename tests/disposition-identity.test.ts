import { expect, it } from 'vitest';
import { dispositionIdentity } from '../src/domain/disposition-identity';

const request = {
  requester_id: 'author', giver_id: 'official-to', recipient_id: 'author',
  recipient: { full_name: 'Pembuat Uji' },
  letter: { recipient_user_id: 'official-to', officialRecipient: { full_name: 'Penerima Surat Uji' } },
};

it('uses Kepada for a pending decision and does not expose it as a task', () => {
  expect(dispositionIdentity(request, 'official-to')).toMatchObject({
    recipientName: 'Penerima Surat Uji', pending: true, task: false, canDecide: true,
  });
  expect(dispositionIdentity(request, 'author').canDecide).toBe(false);
  expect(dispositionIdentity({ ...request, giver_id: 'author' }, 'author').canDecide).toBe(false);
  expect(dispositionIdentity({ ...request, letter: null }, 'official-to').recipientName).toBe('Belum tercatat');
});

it('uses the assigned recipient only once follow-up exists', () => {
  const followUp = {...request, request_decision: 'FOLLOW_UP', recipient_id: 'direct-report', recipient: { full_name: 'Pelaksana Uji' }};
  expect(dispositionIdentity(followUp, 'direct-report')).toMatchObject({
    recipientName: 'Pelaksana Uji', pending: false, task: true, canDecide: false,
  });
  expect(dispositionIdentity({ ...request, request_decision: 'APPROVED' }, 'official-to').task).toBe(false);
});
