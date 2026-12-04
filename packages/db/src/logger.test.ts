import { expect, test } from 'bun:test';
import { redactDriverMessage } from './logger';

const EMAIL = 'ada@example.com';

test('a Postgres key detail loses its value and keeps the error code', () => {
  const message = redactDriverMessage(
    `Raw query failed. Code: \`23505\`. Message: \`ERROR: duplicate key value violates unique constraint "users_email_key"\nDETAIL: Key (email)=(${EMAIL}) already exists.\``
  );

  expect(message).not.toContain(EMAIL);
  expect(message).toContain('Code: `23505`');
  expect(message).toContain('Key (email)=([REDACTED])');
});

test('a quoted ClickHouse value is removed and the error code kept', () => {
  const message = redactDriverMessage(
    `Code: 27. DB::Exception: Cannot parse input: expected '"' before: '${EMAIL}","Ada"': (at row 1)`
  );

  expect(message).not.toContain(EMAIL);
  expect(message).toContain('Code: 27.');
});

test('an email ClickHouse echoes unquoted is removed', () => {
  const message = redactDriverMessage(
    `Cannot parse uuid ${EMAIL}: Cannot parse UUID from String: In scope SELECT toUUID('${EMAIL}').`
  );

  expect(message).not.toContain(EMAIL);
  expect(message).toStartWith('Cannot parse uuid [REDACTED]: ');
});

test('a value cut off before its closing quote is removed too', () => {
  expect(redactDriverMessage(`before: '${EMAIL}`)).toBe('before: [REDACTED]');
});

test('an apostrophe in plain text is not a quote', () => {
  const message = "Can't reach database server at `localhost:5432`";
  expect(redactDriverMessage(message)).toBe(message);
});

test('a long message is capped', () => {
  expect(redactDriverMessage('x'.repeat(10_000)).length).toBeLessThan(10_000);
});

test('names of tables, columns and constraints stay readable', () => {
  const message = redactDriverMessage(
    `insert or update on table "accounts" violates foreign key constraint "accounts_userId_fkey"; invalid input syntax for type uuid: "${EMAIL}"`
  );

  expect(message).toBe(
    'insert or update on table "accounts" violates foreign key constraint "accounts_userId_fkey"; invalid input syntax for type uuid: [REDACTED]'
  );
  expect(
    redactDriverMessage("Unknown expression identifier 'profile_idd'")
  ).toBe("Unknown expression identifier 'profile_idd'");
});
