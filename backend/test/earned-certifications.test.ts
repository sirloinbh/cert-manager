import assert from 'node:assert/strict';
import { generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { createServer } from 'node:http';
import { test } from 'node:test';

import type { Pool } from 'pg';

import { createApp } from '../src/app.js';
import { serviceDate } from '../src/standard/http.js';
import { listenLocally } from './helpers.js';

// #239: the portfolio app reads earned certifications and course certificates through one AI tool.
const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
function token(scope: string) {
  const now = Math.floor(Date.now() / 1000);
  const claims = {
    iss: 'shared-ai',
    aud: 'cert-manager',
    sub: 'owner',
    client: 'portfolio',
    scope,
    tool: 'list_earned_certifications',
    jti: randomUUID(),
    iat: now,
    exp: now + 60,
  };
  const body = `${b64({ alg: 'EdDSA', typ: 'JWT' })}.${b64(claims)}`;
  return `${body}.${sign(null, Buffer.from(body), privateKey).toString('base64url')}`;
}

// The tools read the service date themselves, like list_certifications.
const today = serviceDate();
const earned = {
  id: 7,
  name: 'Engineer Information Processing',
  issuer: 'HRD Korea',
  category: 'dev',
  passedOn: '2027-01-15',
  score: null,
  grade: '',
  expiresOn: null,
  daysUntilExpiry: null,
};
const course = {
  title: 'Docker Mastery',
  provider: 'Udemy',
  completedOn: '2027-02-01',
  credentialUrl: 'https://www.udemy.com/certificate/UC-1/',
};

async function call(scope: string, body: unknown = {}) {
  const queries: { text: string; values: unknown[] }[] = [];
  const pool = {
    query: async (text: string, values: unknown[] = []) => {
      queries.push({ text, values });
      if (text.includes('FROM exam_attempts')) return { rows: [earned] };
      if (text.includes('FROM course_certificates')) return { rows: [course] };
      return { rows: [] };
    },
  } as unknown as Pool;
  const toolsPublicKey = publicKey.export({ type: 'spki', format: 'pem' }).toString();
  const server = createServer(createApp(pool, { toolsPublicKey, today: () => today }));
  const port = await listenLocally(server);
  try {
    const response = await fetch(
      `http://127.0.0.1:${port}/internal/tools/list_earned_certifications`,
      {
        method: 'POST',
        headers: { authorization: `Bearer ${token(scope)}`, 'content-type': 'application/json' },
        body: JSON.stringify(body),
      },
    );
    return {
      status: response.status,
      data: (await response.json()) as Record<string, unknown>,
      queries,
    };
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
}

test('the portfolio tool returns earned certifications and course certificates in one shape', async () => {
  const { status, data, queries } = await call('cert-manager:read', { limit: 5 });
  assert.equal(status, 200);
  assert.deepEqual(data['result'], {
    today,
    certifications: [earned],
    courseCertificates: [course],
  });
  const read = queries.filter((query) =>
    /FROM (exam_attempts|course_certificates)/.test(query.text),
  );
  assert.equal(read.length, 2);
  assert.match(read[0]!.text, /outcome IN \('passed', 'scored'\)/);
  // #258: the item id is the goal's id; the attempt id stays only as the tie-break of the order.
  assert.match(read[0]!.text, /c\.id AS "certificationId"/);
  assert.match(read[0]!.text, /"certificationId" AS id/);
  assert.match(read[0]!.text, /ORDER BY "passedOn" DESC, "attemptId" DESC/);
  assert.deepEqual(read[0]!.values, [today, 5]);
  assert.deepEqual(read[1]!.values, [5]);
});

test('a call without the read scope is refused and reads nothing', async () => {
  const { status, queries } = await call('cert-manager:other');
  assert.equal(status, 403);
  assert.ok(queries.every((query) => !/FROM (exam_attempts|course_certificates)/.test(query.text)));
});

test('a limit outside 1 to 200 is a 400', async () => {
  assert.equal((await call('cert-manager:read', { limit: 0 })).status, 400);
  assert.equal((await call('cert-manager:read', { limit: 201 })).status, 400);
});
