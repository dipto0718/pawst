// Structured logs, response-time tracking and a small circuit breaker.
import crypto from 'node:crypto';

export const requestId = () => crypto.randomBytes(6).toString('hex');

// One JSON object per line, so any hosting log viewer can search it. Never log emails, bodies or full URLs.
export function log(level, event, fields = {}) {
  const line = JSON.stringify({ time: new Date().toISOString(), level, event, ...fields });
  if (level === 'error') console.error(line); else console.log(line);
}

const SAMPLES = 1000;
const overall = [];
const byRoute = new Map();
const totals = { requests: 0, serverErrors: 0 };

function push(list, value, max) {
  list.push(value);
  if (list.length > max) list.shift();
}
export function percentile(values, fraction) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * fraction) - 1)];
}

// Routes that wait on outside services are tracked separately, so they do not hide a slow Pawstation.
export function recordRequest(route, ms, status, external) {
  totals.requests += 1;
  if (status >= 500) totals.serverErrors += 1;
  if (!external) push(overall, ms, SAMPLES);
  if (!byRoute.has(route)) byRoute.set(route, { external, times: [] });
  push(byRoute.get(route).times, ms, 200);
}
export function performanceReport() {
  const round = (n) => Math.round(n * 10) / 10;
  return {
    ...totals, p50: round(percentile(overall, 0.5)), p95: round(percentile(overall, 0.95)),
    slowest: [...byRoute].map(([route, r]) => ({ route, external: Boolean(r.external), count: r.times.length, p95: round(percentile(r.times, 0.95)) }))
      .sort((a, b) => b.p95 - a.p95).slice(0, 8),
  };
}

// After repeated failures, stop calling a broken service for a while so visitors are not left waiting.
export function circuitBreaker({ failures = 3, coolDownMs = 60_000 } = {}) {
  let failed = 0;
  let openUntil = 0;
  return {
    isOpen: () => Date.now() < openUntil,
    success() { failed = 0; },
    failure() { failed += 1; if (failed >= failures) { openUntil = Date.now() + coolDownMs; failed = 0; } },
  };
}
