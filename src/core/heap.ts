// A binary heap of whole numbers (cells, nodes) by priority, least first: what
// a search over a grid pulls the next place to look at from.
//
//   const heap = new MinHeap();
//   heap.push(cell, cost);
//   while (heap.size) { const cell = heap.pop(); … }

export class MinHeap {
  private k: number[] = [];
  private p: number[] = [];

  get size(): number {
    return this.k.length;
  }

  push(key: number, priority: number): void {
    const K = this.k;
    const P = this.p;
    let i = K.length;
    K.push(key);
    P.push(priority);
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (P[up] <= priority) break;
      K[i] = K[up];
      P[i] = P[up];
      i = up;
    }
    K[i] = key;
    P[i] = priority;
  }

  // The key with the least priority, taken out. (Only while there's one.)
  pop(): number {
    const K = this.k;
    const P = this.p;
    const top = K[0];
    const key = K.pop() as number;
    const priority = P.pop() as number;
    if (K.length) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= K.length) break;
        if (c + 1 < K.length && P[c + 1] < P[c]) c++;
        if (P[c] >= priority) break;
        K[i] = K[c];
        P[i] = P[c];
        i = c;
      }
      K[i] = key;
      P[i] = priority;
    }
    return top;
  }

  clear(): void {
    this.k.length = 0;
    this.p.length = 0;
  }
}
