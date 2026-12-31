type PriorityQueueEntry = {
  id: string;
  priority: number;
};

function compareEntries(a: PriorityQueueEntry, b: PriorityQueueEntry) {
  return a.priority === b.priority
    ? a.id === b.id
      ? 0
      : a.id > b.id
        ? 1
        : -1
    : a.priority - b.priority;
}

export class PriorityQueue {
  private readonly heap: PriorityQueueEntry[] = [];
  private readonly indexMap = new Map<string, number>();
  private readonly getCount = () => this.heap.length;

  push(id: string, priority: number = 0) {
    const existingIndex = this.indexMap.get(id);
    if (existingIndex !== undefined) {
      const entry = this.heap[existingIndex];
      if (entry.priority === priority) {
        return;
      }
      entry.priority = priority;
      this.rebalance(existingIndex);
      return;
    }

    const index = this.heap.length;
    this.heap.push({ id, priority });
    this.indexMap.set(id, index);
    this.siftUp(index);
  }

  pop(minimumPriority?: number) {
    const top = this.heap[0];
    if (!top) {
      return null;
    }

    if (minimumPriority !== undefined && top.priority < minimumPriority) {
      return null;
    }

    this.indexMap.delete(top.id);
    const last = this.heap.pop();
    if (this.heap.length > 0 && last) {
      this.heap[0] = last;
      this.indexMap.set(last.id, 0);
      this.siftDown(0);
    }

    return top.id;
  }

  remove(id: string) {
    const index = this.indexMap.get(id);
    if (index === undefined) {
      return false;
    }

    this.indexMap.delete(id);
    const last = this.heap.pop();
    if (index < this.heap.length && last) {
      this.heap[index] = last;
      this.indexMap.set(last.id, index);
      this.rebalance(index);
    }

    return true;
  }

  has(id: string) {
    return this.indexMap.has(id);
  }

  clear() {
    this.heap.length = 0;
    this.indexMap.clear();
  }

  setPriority(id: string, priority: number) {
    const index = this.indexMap.get(id);
    if (index === undefined) {
      return;
    }
    const entry = this.heap[index];
    if (entry.priority === priority) {
      return;
    }
    entry.priority = priority;
    this.rebalance(index);
  }

  get length() {
    return this.getCount;
  }

  private rebalance(index: number) {
    const moved = this.siftUp(index);
    if (moved === index) {
      this.siftDown(index);
    }
  }

  private swap(i: number, j: number) {
    const first = this.heap[i];
    const second = this.heap[j];
    this.heap[i] = second;
    this.heap[j] = first;
    this.indexMap.set(second.id, i);
    this.indexMap.set(first.id, j);
  }

  private siftUp(index: number) {
    let current = index;
    while (current > 0) {
      const parent = (current - 1) >> 1;
      if (compareEntries(this.heap[current], this.heap[parent]) > 0) {
        this.swap(current, parent);
        current = parent;
      } else {
        break;
      }
    }
    return current;
  }

  private siftDown(index: number) {
    let current = index;
    const size = this.heap.length;
    while (true) {
      const left = current * 2 + 1;
      const right = left + 1;
      let largest = current;

      if (
        left < size &&
        compareEntries(this.heap[left], this.heap[largest]) > 0
      ) {
        largest = left;
      }
      if (
        right < size &&
        compareEntries(this.heap[right], this.heap[largest]) > 0
      ) {
        largest = right;
      }
      if (largest === current) {
        break;
      }
      this.swap(current, largest);
      current = largest;
    }
  }
}
