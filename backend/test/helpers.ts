import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { TestContext } from 'node:test';

import type { Pool } from 'pg';

import { createApp } from '../src/app.js';
import { operations } from '../src/openapi.js';
import { expectResponse } from './standard/response.js';

// Ports above 1023 that fetch refuses. Windows can hand these out, and then a request fails with "bad port".
const refusedPorts = new Set([
  1719, 1720, 1723, 2049, 3659, 4045, 4190, 5060, 5061, 6000, 6566, 6665, 6666, 6667, 6668, 6669,
  6679, 6697, 10080,
]);

export async function listenLocally(server: Server) {
  for (let tries = 0; tries < 100; tries++) {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const { port } = server.address() as AddressInfo;
    if (!refusedPorts.has(port)) return port;
    server.close();
    await once(server, 'close');
  }
  throw new Error('No local port that fetch accepts');
}

type Call = (
  path: string,
  init?: { method?: string; body?: unknown; headers?: Record<string, string> },
) => Promise<{ status: number; data: Record<string, unknown>; headers: Headers }>;

// The routes whose answer is described, with the path as a pattern; `:id` stands for one segment.
const described = Object.entries(operations)
  .filter(([, operation]) => operation.response)
  .map(([route]) => {
    const [method, path = ''] = route.split(' ');
    return { route, method, pattern: new RegExp(`^${path.replace(/:\w+/g, '[^/]+')}$`) };
  });
// A fixed path (/latest) wins over one with an id.
described.sort((a, b) => Number(a.route.includes(':')) - Number(b.route.includes(':')));

/** Every success answer a test receives must match the operation table (#419). */
function checkAnswer(method: string, path: string, status: number, data: unknown) {
  if (status >= 300) return;
  const plain = path.split('?')[0] ?? '';
  const found = described.find((item) => item.method === method && item.pattern.test(plain));
  if (found) expectResponse(operations, found.route, { status, data });
}

export async function withApi(
  pool: Pool,
  run: (call: Call) => Promise<void>,
  options: Parameters<typeof createApp>[1] = {},
) {
  const server = createServer(createApp(pool, options));
  const port = await listenLocally(server);
  try {
    await run(async (path, init = {}) => {
      const response = await fetch(`http://127.0.0.1:${port}${path}`, {
        method: init.method ?? 'GET',
        headers: {
          ...(init.body === undefined ? {} : { 'content-type': 'application/json' }),
          ...init.headers,
        },
        ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
      });
      // 204 No Content has no body.
      const text = await response.text();
      const data = (text ? JSON.parse(text) : {}) as Record<string, unknown>;
      checkAnswer(init.method ?? 'GET', path, response.status, data);
      return { status: response.status, data, headers: response.headers };
    });
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
}

/** Collects the storage error lines (#393) logged until the test ends. `time` is checked and left out. */
export function storageErrors(t: TestContext) {
  const logged = t.mock.method(console, 'error', () => undefined);
  return () =>
    logged.mock.calls
      .map((call) => String(call.arguments[0]))
      .filter((line) => line.includes('"event":"storage_'))
      .map((line) => {
        assert.ok(line.includes('"level":"error"') && !line.includes('\n'), 'one line, as counted');
        const { time, ...rest } = JSON.parse(line) as Record<string, unknown>;
        assert.ok(!Number.isNaN(Date.parse(String(time))));
        return rest;
      });
}
