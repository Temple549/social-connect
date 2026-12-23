import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyTestEnvironment, assertSafeTestMongoUri } from './support/test-environment';

test('accepts local databases named as test databases', () => {
  for (const uri of [
    'mongodb://127.0.0.1:27017/socialconnect_test?directConnection=true',
    'mongodb://user:pass@localhost:27017/app_test?authSource=admin',
    'mongodb://localhost:1,127.0.0.1:2/app_test',
  ]) {
    assert.doesNotThrow(() => assertSafeTestMongoUri(uri));
  }
});

test('refuses remote, ambiguous and non-test databases', () => {
  for (const uri of [
    '',
    'mongodb+srv://user:pass@cluster.example.net/app_test',
    'mongodb://db.example.net:27017/app_test',
    'mongodb://localhost:27017,db.example.net:27017/app_test',
    'mongodb://localhost/app_test@db.example.net/app_test',
    'mongodb://localhost:27017/socialconnect',
    'mongodb://localhost:27017/',
  ]) {
    assert.throws(() => assertSafeTestMongoUri(uri), /Refusing to run tests/);
  }
});

test('does not reveal the URI when refusing', () => {
  assert.throws(
    () => assertSafeTestMongoUri('mongodb+srv://user:topsecret@cluster.example.net/app'),
    (error: Error) => !error.message.includes('topsecret')
  );
});

test('replaces real service settings with test values', () => {
  const environment: NodeJS.ProcessEnv = {
    MONGODB_URI: 'mongodb+srv://real.example.net/live',
    META_APP_SECRET: 'real',
    RESEND_API_KEY: 'real',
    MAIL_FROM: 'real@example.net',
    REDIS_HOST: 'redis.example.net',
  };
  applyTestEnvironment(environment);

  assert.match(environment.MONGODB_URI ?? '', /127\.0\.0\.1.*_test/);
  assert.equal(environment.META_APP_SECRET, 'test-app-secret');
  assert.equal(environment.RESEND_API_KEY, 'test-resend-key');
  assert.equal(environment.MAIL_FROM, '');
  assert.equal(environment.REDIS_HOST, '127.0.0.1');
});
