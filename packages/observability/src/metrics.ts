export interface CounterMetric {
  name: string;
  value: number;
}

export interface MetricRegistry {
  incrementCounter(name: string, value?: number): void;
  getCounter(name: string): number;
}

export function createInMemoryMetricRegistry(): MetricRegistry {
  const counters = new Map<string, number>();

  return {
    incrementCounter(name: string, value = 1) {
      counters.set(name, (counters.get(name) ?? 0) + value);
    },
    getCounter(name: string) {
      return counters.get(name) ?? 0;
    }
  };
}
