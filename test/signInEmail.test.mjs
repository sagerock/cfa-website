import test from 'node:test';
import assert from 'node:assert/strict';

import { buildSignInEmail, SIGN_IN_SUBJECT } from '../supabase/functions/_shared/signInEmail.js';

const link = 'https://learn.centerforanthroposophy.org/learn/auth?token_hash=abc123&type=email';
const requestUrl = 'https://learn.centerforanthroposophy.org/learn/sign-in';

test('sign-in email carries the link in both parts and keeps the subject', () => {
  const email = buildSignInEmail({ firstName: 'Karen', signInLink: link, requestUrl });
  assert.equal(email.subject, SIGN_IN_SUBJECT);
  assert.match(email.text, /^Dear Karen,/);
  assert.ok(email.text.includes(link));
  assert.ok(email.text.includes(requestUrl));
  // The & in the link is HTML-escaped inside the href, which mail programs decode back.
  assert.ok(email.html.includes('href="https://learn.centerforanthroposophy.org/learn/auth?token_hash=abc123&amp;type=email"'));
  assert.ok(email.html.includes(`href="${requestUrl}"`));
  assert.match(email.html, /Center for Anthroposophy/);
  assert.match(email.html, />Sign in</);
  assert.match(email.html, /Or paste this link/);
  assert.match(email.html, /expires shortly/);
  assert.doesNotMatch(email.html, /SageRock/);
});

test('a name with markup is escaped in the HTML, and a missing name falls back', () => {
  const email = buildSignInEmail({ firstName: '<b>Ann</b>', signInLink: link, requestUrl });
  assert.ok(email.html.includes('Dear &lt;b&gt;Ann&lt;/b&gt;,'));
  assert.ok(!email.html.includes('<b>Ann</b>'));
  const fallback = buildSignInEmail({ firstName: '', signInLink: link, requestUrl });
  assert.match(fallback.text, /^Dear colleague,/);
  const spaces = buildSignInEmail({ firstName: '   ', signInLink: link, requestUrl });
  assert.match(spaces.text, /^Dear colleague,/);
  assert.match(email.text, /works once/);
});
