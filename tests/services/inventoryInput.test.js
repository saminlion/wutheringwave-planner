import { describe, it, expect } from 'vitest';
import { parseAdd, parseTotal, MAX_QTY } from '@/services/inventoryInput';

/**
 * The planner's stock box: one box, two actions and no mode — a number is what was received
 * (added), `=N` overwrites the total. Anything that can't be meant is refused with a reason
 * instead of quietly changing the stock.
 */
describe('parseAdd — the received-amount box', () => {
  it('a number is a received amount; commas, spaces and a leading + are fine', () => {
    expect(parseAdd('20')).toEqual({ n: 20 });
    expect(parseAdd('35,000')).toEqual({ n: 35000 });
    expect(parseAdd(' 1 200 ')).toEqual({ n: 1200 });
    expect(parseAdd('+5')).toEqual({ n: 5 });
  });

  it('"=N" overwrites the total, and =0 clears it', () => {
    expect(parseAdd('=339')).toEqual({ set: 339 });
    expect(parseAdd('=1,000')).toEqual({ set: 1000 });
    expect(parseAdd('=0')).toEqual({ set: 0 });
  });

  it('blank is "nothing to do", never 0', () => {
    expect(parseAdd('')).toEqual({ empty: true });
    expect(parseAdd('   ')).toEqual({ empty: true });
    expect(parseAdd(undefined)).toEqual({ empty: true });
  });

  it('refuses what adds nothing or can\'t be meant, with the reason', () => {
    expect(parseAdd('0')).toEqual({ err: 'planner.input.zero' });
    expect(parseAdd('-3')).toEqual({ err: 'planner.input.negative' });
    expect(parseAdd('1.5')).toEqual({ err: 'planner.input.no_decimal' });
    expect(parseAdd('abc')).toEqual({ err: 'planner.input.add_int' });
    expect(parseAdd('=')).toEqual({ err: 'planner.input.total_after_eq' });
    expect(parseAdd('=-1')).toEqual({ err: 'planner.input.total_int' });
    expect(parseAdd('=2.5')).toEqual({ err: 'planner.input.total_no_decimal' });
    expect(parseAdd(String(MAX_QTY))).toEqual({ err: 'planner.input.too_big' });
    expect(parseAdd(`=${MAX_QTY}`)).toEqual({ err: 'planner.input.too_big' });
  });
});

describe('parseTotal — the overwrite box', () => {
  it('a whole number from 0', () => {
    expect(parseTotal('0')).toEqual({ n: 0 });
    expect(parseTotal('12,345')).toEqual({ n: 12345 });
  });
  it('refuses negatives, decimals and text', () => {
    expect(parseTotal('-1').err).toBe('planner.input.total_int');
    expect(parseTotal('1.5').err).toBe('planner.input.total_no_decimal');
    expect(parseTotal('x').err).toBe('planner.input.total_int');
    expect(parseTotal('').err).toBe('planner.input.total_int');
  });
});
