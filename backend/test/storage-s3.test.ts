import assert from 'node:assert/strict';
import { test } from 'node:test';

import { storageFromEnv } from '../src/storage-s3.js';

test('without FILE_BUCKET there is no storage, and a blank name counts as unset', () => {
  assert.equal(storageFromEnv({}), undefined);
  assert.equal(storageFromEnv({ FILE_BUCKET: '  ' }), undefined);
});

test('with FILE_BUCKET the S3 storage is made without contacting AWS', () => {
  const storage = storageFromEnv({ FILE_BUCKET: 'some-bucket', AWS_REGION: 'ap-northeast-2' });
  assert.equal(typeof storage?.put, 'function');
  assert.equal(typeof storage?.get, 'function');
  assert.equal(typeof storage?.delete, 'function');
});
