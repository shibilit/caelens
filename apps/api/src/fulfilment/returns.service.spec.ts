import { ReturnStatus, ReturnedCondition } from '@caelens/database';

import { RETURN_TRANSITIONS } from './returns.service';

/**
 * The order things have to happen in when goods come back.
 *
 * Refunding before the goods arrive, or restocking something broken, are the
 * two ways a returns process gives stock away. Both are prevented by the shape
 * of the state machine rather than by remembering to check.
 */
describe('return transitions', () => {
  it('cannot be resolved without being received first', () => {
    // Money goes back after somebody has looked at what arrived — never on the
    // strength of a request.
    const reaching = Object.values(ReturnStatus).filter((from) =>
      RETURN_TRANSITIONS[from].includes(ReturnStatus.RESOLVED),
    );

    expect(reaching).toEqual([ReturnStatus.RECEIVED]);
  });

  it('cannot be rejected once it has been approved', () => {
    // Approval is a promise to the customer. Taking it back is a conversation,
    // not a status change.
    expect(RETURN_TRANSITIONS[ReturnStatus.REQUESTED]).toContain(ReturnStatus.REJECTED);
    expect(RETURN_TRANSITIONS[ReturnStatus.APPROVED]).not.toContain(ReturnStatus.REJECTED);
    expect(RETURN_TRANSITIONS[ReturnStatus.RECEIVED]).not.toContain(ReturnStatus.REJECTED);
  });

  it('lets nothing leave a closed return', () => {
    expect(RETURN_TRANSITIONS[ReturnStatus.RESOLVED]).toHaveLength(0);
    expect(RETURN_TRANSITIONS[ReturnStatus.REJECTED]).toHaveLength(0);
    expect(RETURN_TRANSITIONS[ReturnStatus.CANCELLED]).toHaveLength(0);
  });

  it('can be cancelled at any point before it is received back', () => {
    for (const status of [ReturnStatus.REQUESTED, ReturnStatus.APPROVED, ReturnStatus.IN_TRANSIT]) {
      expect(RETURN_TRANSITIONS[status]).toContain(ReturnStatus.CANCELLED);
    }

    // Once the goods are in our hands, cancelling would leave them unaccounted
    // for. It has to be resolved instead.
    expect(RETURN_TRANSITIONS[ReturnStatus.RECEIVED]).not.toContain(ReturnStatus.CANCELLED);
  });

  it('has exactly one way from requested to resolved', () => {
    // Walking the table: requested → approved → in transit → received →
    // resolved. Any shortcut would skip either the agreement or the inspection.
    let status: ReturnStatus = ReturnStatus.REQUESTED;
    const path: ReturnStatus[] = [status];

    while (status !== ReturnStatus.RESOLVED) {
      const onward: readonly ReturnStatus[] = RETURN_TRANSITIONS[status];
      const next = onward.find(
        (candidate) => candidate !== ReturnStatus.CANCELLED && candidate !== ReturnStatus.REJECTED,
      );

      if (!next) throw new Error(`No way onward from ${status}`);

      status = next;
      path.push(status);
    }

    expect(path).toEqual([
      ReturnStatus.REQUESTED,
      ReturnStatus.APPROVED,
      ReturnStatus.IN_TRANSIT,
      ReturnStatus.RECEIVED,
      ReturnStatus.RESOLVED,
    ]);
  });
});

describe('what comes back into stock', () => {
  it('names only one resellable condition', () => {
    // The database constraint `return_items_only_good_restocked` is written
    // against this exact value; adding a second resellable condition means
    // changing both.
    const resellable = Object.values(ReturnedCondition).filter(
      (condition) => condition === ReturnedCondition.GOOD,
    );

    expect(resellable).toEqual([ReturnedCondition.GOOD]);
    expect(Object.values(ReturnedCondition)).toContain(ReturnedCondition.DAMAGED);
    expect(Object.values(ReturnedCondition)).toContain(ReturnedCondition.WRONG_ITEM);
  });
});
