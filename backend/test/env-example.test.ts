import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (name: string) =>
  readFileSync(new URL(`../../${name}`, import.meta.url), 'utf8').replaceAll('\r\n', '\n');

// #418 The API container stopped at startup for a value that no setup file mentioned.
test('.env.example names every variable compose gives to the api container', () => {
  const api = /\n {2}api:\n([\s\S]*?)\n {2}web:\n/.exec(read('compose.yaml'))?.[1] ?? '';
  const asked = [...api.matchAll(/\$\{([A-Z_]+)/g)].map((match) => match[1] ?? '');
  assert.ok(asked.includes('OWNER_USER_ID'), 'the api service was found in compose.yaml');
  // A line that starts with "# KEY=" documents an optional value.
  const listed = [...read('.env.example').matchAll(/^(?:# )?([A-Z_]+)=/gm)].map((m) => m[1]);
  // The deploy script sets the image tag itself.
  const missing = asked.filter((name) => name !== 'IMAGE_TAG' && !listed.includes(name));
  assert.deepEqual([...new Set(missing)], []);
});
