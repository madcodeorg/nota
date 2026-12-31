import { describe, expect, test } from 'vitest';

import { PriorityQueue } from '../priority-queue';

describe('Priority Queue', () => {
  test('priority', () => {
    const queue = new PriorityQueue();

    queue.push('foo', 1);
    queue.push('bar', 2);
    queue.push('baz', 0);

    expect(queue.pop()).toBe('bar');
    expect(queue.pop()).toBe('foo');
    expect(queue.pop()).toBe('baz');
    expect(queue.pop()).toBe(null);

    queue.push('B', 1);
    queue.push('A', 1);

    // if priority same then follow id binary order
    expect(queue.pop()).toBe('B');
    expect(queue.pop()).toBe('A');
    expect(queue.pop()).toBe(null);

    queue.push('A', 1);
    queue.push('B', 2);
    queue.push('A', 3); // same id but different priority, update the priority

    expect(queue.pop()).toBe('A');
    expect(queue.pop()).toBe('B');
    expect(queue.pop()).toBe(null);

    queue.push('A', 1);
    queue.push('B', 2);
    queue.remove('B');

    expect(queue.pop()).toBe('A');
    expect(queue.pop()).toBe(null);
  });

  test('handles setPriority, minimumPriority, removal, and large sequential workloads', () => {
    const queue = new PriorityQueue();

    queue.push('low', 1);
    queue.push('mid', 5);
    queue.push('high', 10);
    queue.setPriority('low', 20);
    queue.setPriority('high', 2);
    queue.setPriority('missing', 100);

    expect(queue.has('missing')).toBe(false);
    expect(queue.length()).toBe(3);
    expect(queue.pop(25)).toBe(null);
    expect(queue.pop(10)).toBe('low');
    expect(queue.remove('mid')).toBe(true);
    expect(queue.remove('mid')).toBe(false);
    expect(queue.pop()).toBe('high');
    expect(queue.pop()).toBe(null);

    const count = 10_000;
    for (let i = 0; i < count; i++) {
      queue.push(`archive-${String(i).padStart(6, '0')}`, 0);
    }
    queue.setPriority('archive-000042', 1100);
    expect(queue.length()).toBe(count);
    expect(queue.pop()).toBe('archive-000042');
    expect(queue.pop()).toBe('archive-009999');
    expect(queue.pop()).toBe('archive-009998');

    queue.clear();
    expect(queue.length()).toBe(0);
    for (let i = count - 1; i >= 0; i--) {
      queue.push(`archive-${String(i).padStart(6, '0')}`, 0);
    }
    expect(queue.pop()).toBe('archive-009999');
    expect(queue.pop()).toBe('archive-009998');
  });
});
