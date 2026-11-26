import test from 'node:test';
import assert from 'node:assert/strict';
import { findActions } from '../src/keeper.ts';

const now = 1_700_000_000;

test('keeper marks late at 30 days and default at 90', () => {
  const actions = findActions(
    [
      { id: '1', pool: 'P', status: 'Funded', due_date: String(now - 31 * 86_400), advance: '100' },
      { id: '2', pool: 'P', status: 'Late', due_date: String(now - 91 * 86_400), advance: '100' },
      { id: '3', pool: 'P', status: 'Funded', due_date: String(now - 10 * 86_400), advance: '100' },
      { id: '4', pool: 'P', status: 'Repaid', due_date: String(now - 200 * 86_400), advance: '100' },
    ],
    { lateAfterDays: 30, defaultAfterDays: 90 },
    now,
  );
  assert.deepEqual(actions.map((a) => [a.invoiceId, a.method]), [
    ['1', 'mark_late'],
    ['2', 'mark_default'],
  ]);
});
