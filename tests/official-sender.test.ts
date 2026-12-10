import { describe, expect, it } from 'vitest';
import { internalSenderOptions, resolveInternalSender, type OrganizationMember } from '../src/domain/official-sender';

const staff: OrganizationMember = { id: 'staff', role: 'STF', unitId: 'fin' };
const gm: OrganizationMember = { id: 'gm', role: 'GM', unitId: 'fin' };
const otherGm: OrganizationMember = { id: 'other-gm', role: 'GM', unitId: 'other' };
const deputy: OrganizationMember = { id: 'deputy', role: 'GM', unitId: 'fin' };
const sm: OrganizationMember = { id: 'sm', role: 'SM', unitId: 'fin' };
const otherSm: OrganizationMember = { id: 'other-sm', role: 'SM', unitId: 'other' };
const director: OrganizationMember = { id: 'director', role: 'DIR', unitId: 'root' };
const units = [{ id: 'fin', parentId: 'root' }, { id: 'other', parentId: 'root' }, { id: 'root', parentId: null }];

describe('R.05 internal official sender rules', () => {
  it('uses the creator for a peer or subordinate without approval', () => {
    expect(resolveInternalSender(staff, { ...staff, id: 'peer' }, [], units)).toEqual({ senderId: 'staff', approverId: null });
  });

  it('uses a related GM for a Staff letter to a same-unit SM', () => {
    expect(resolveInternalSender(staff, sm, [gm, otherGm, otherSm, director], units)).toEqual({ senderId: 'gm', approverId: 'gm' });
    expect(internalSenderOptions(staff, sm, [otherGm, otherSm, director], units)).toEqual([]);
    expect(internalSenderOptions(staff, sm, [gm, sm], units)).not.toContain(sm);
  });

  it('uses only company GMs for the Director', () => {
    const officials = [gm, sm, otherGm, otherSm, director];
    expect(internalSenderOptions(staff, director, officials, units)).toEqual([gm, otherGm]);
    expect(resolveInternalSender(staff, director, officials, units, 'other-gm').approverId).toBe('other-gm');
    expect(() => resolveInternalSender(staff, director, officials, units, 'sm')).toThrow();
    expect(resolveInternalSender(gm, director, officials, units)).toEqual({ senderId: 'gm', approverId: null });
    expect(() => resolveInternalSender(staff, director, officials, units, 'other-sm')).toThrow();
  });

  it('keeps the recipient-level rule for a creator above Staff', () => {
    expect(internalSenderOptions(gm, otherSm, [staff, gm, sm, director], units)).toEqual([sm]);
    expect(resolveInternalSender(staff, otherSm, [gm, sm, otherSm], units)).toEqual({ senderId: 'sm', approverId: 'sm' });
    expect(resolveInternalSender(sm, otherSm, [gm, sm, otherSm], units)).toEqual({ senderId: 'sm', approverId: null });
    expect(() => resolveInternalSender(staff, otherSm, [gm, otherSm], units, 'gm')).toThrow();
    expect(resolveInternalSender(sm, otherGm, [staff, gm, sm, director], units)).toEqual({ senderId: 'sm', approverId: null });
  });

  it('blocks self-addressed and directly addressed letters to the only eligible superior', () => {
    expect(internalSenderOptions(gm, gm, [gm], units)).toEqual([]);
    expect(() => resolveInternalSender(staff, gm, [gm, otherGm, director], units)).toThrow('Tidak ada pengirim resmi');
  });

  it('only accepts the Senior Manager of the source unit for the GM', () => {
    expect(resolveInternalSender(staff, gm, [sm, otherSm, deputy], units)).toEqual({ senderId: 'sm', approverId: 'sm' });
    expect(resolveInternalSender({...staff, unitId:'other'}, gm, [sm, otherSm], units)).toEqual({ senderId: 'other-sm', approverId: 'other-sm' });
    expect(resolveInternalSender(sm, gm, [sm, otherSm], units)).toEqual({ senderId: 'sm', approverId: null });
    for (const forged of [staff.id, otherSm.id, deputy.id]) {
      expect(() => resolveInternalSender(staff, gm, [sm, otherSm, deputy], units, forged)).toThrow();
    }
  });
});
