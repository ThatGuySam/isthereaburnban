/**
 * Hard limit for the CPU and timing tests, in milliseconds at p95.
 * Typical results are under 5 ms. This only catches code that became much slower.
 * Run `bun run bench:sources` to compare timings between commits.
 */
export const SPEED_LIMIT_MS = 100;
