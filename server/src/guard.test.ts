import { describe, expect, it } from 'vitest';
import { addressKey, COST, Guesses, Meter } from './guard';

describe('the name an address is counted under', () => {
  it('is the address itself for IPv4', () => {
    expect(addressKey('203.0.113.7')).toBe('203.0.113.7');
  });

  it('is the network, the first half, for IPv6', () => {
    expect(addressKey('2001:db8:85a3:8d3:1319:8a2e:370:7348')).toBe('2001:db8:85a3:8d3');
    // One phone can use any address in its network; they all count as one.
    expect(addressKey('2001:db8:85a3:8d3::1')).toBe('2001:db8:85a3:8d3');
    expect(addressKey('2001:DB8:85A3:08D3:ffff:ffff:ffff:ffff')).toBe('2001:db8:85a3:8d3');
  });

  it('fills in the groups a short form leaves out', () => {
    expect(addressKey('2001:db8::1')).toBe('2001:db8:0:0');
    expect(addressKey('::1')).toBe('0:0:0:0');
    expect(addressKey('2001:db8:1:2:3::')).toBe('2001:db8:1:2');
  });

  it('has one name for every request without an address', () => {
    expect(addressKey(null)).toBe('unknown');
    expect(addressKey('')).toBe('unknown');
  });
});

describe('what a connection costs', () => {
  it('makes a new room dearest and coming back cheapest', () => {
    expect(COST.make).toBeGreaterThan(COST.find);
    expect(COST.find).toBeGreaterThanOrEqual(COST.play);
    expect(COST.play).toBeGreaterThan(COST.back);
  });
});

describe('how much a connection may say', () => {
  it('lets a player talk and cuts a flood', () => {
    const meter = new Meter(5, 1000);
    for (let i = 0; i < 5; i++) expect(meter.allow('a', 100 + i)).toBe(true);
    expect(meter.allow('a', 200)).toBe(false);
    // Somebody else is not affected.
    expect(meter.allow('b', 200)).toBe(true);
  });

  it('starts counting afresh after a while, and when told to forget', () => {
    const meter = new Meter(2, 1000);
    meter.allow('a', 0);
    meter.allow('a', 1);
    expect(meter.allow('a', 2)).toBe(false);
    expect(meter.allow('a', 1000)).toBe(true);
    meter.allow('a', 1001);
    meter.forget('a');
    expect(meter.allow('a', 1002)).toBe(true);
  });
});

describe('wrong room numbers', () => {
  it('are allowed a few, then every number is refused', () => {
    const guesses = new Guesses([], 3, 1000);
    for (let i = 0; i < 3; i++) {
      expect(guesses.attempt(i)).toBe(true);
      expect(guesses.settle(true, i)).toHaveLength(i + 1);
    }
    expect(guesses.attempt(10)).toBe(false);
  });

  it('do not count against someone who gets the number right', () => {
    const guesses = new Guesses([], 3, 1000);
    for (let i = 0; i < 50; i++) {
      expect(guesses.attempt(i)).toBe(true);
      expect(guesses.settle(false, i)).toBeNull();
    }
  });

  it('are held to the limit even when many are tried at the same instant', () => {
    const guesses = new Guesses([], 3, 1000);
    const allowed = Array.from({ length: 100 }, () => guesses.attempt(0)).filter(Boolean).length;
    expect(allowed).toBe(3);
    // Those that turn out right give their place back.
    guesses.settle(false, 1);
    expect(guesses.attempt(2)).toBe(true);
  });

  it('are forgotten after a while', () => {
    const guesses = new Guesses([], 2, 1000);
    guesses.attempt(0);
    guesses.settle(true, 0);
    guesses.attempt(500);
    guesses.settle(true, 500);
    expect(guesses.attempt(999)).toBe(false);
    expect(guesses.attempt(1000)).toBe(true);
    expect(guesses.settle(true, 1000)).toEqual([500, 1000]);
  });

  it('are remembered from before the server slept', () => {
    const guesses = new Guesses([100, 200, 300], 3, 1000);
    expect(guesses.attempt(400)).toBe(false);
    expect(guesses.attempt(1100)).toBe(true);
  });
});
