import test from 'node:test';
import assert from 'node:assert/strict';

import { buildResidencyEmailText } from '../supabase/functions/_shared/residencyEmail.js';

const base = {
  firstName: 'Karen',
  programTitle: 'the October residency in Keene',
  offerName: 'October residency — one participant',
  amount: '$850.00',
  transactionId: '1234567890',
  seats: 1,
  participants: [],
  details: [
    'Friday, October 9 through Tuesday, October 13, 2026',
    'Gathering Waters Charter School, Keene, New Hampshire',
  ],
  cancellationUrl: 'https://learn.centerforanthroposophy.org/policies/cancellation/',
  contactEmail: 'office@centerforanthroposophy.org',
};

test('an in-person confirmation names the dates and never offers a sign-in link', () => {
  const text = buildResidencyEmailText(base);
  assert.match(text, /Dear Karen,/);
  assert.match(text, /October 9 through Tuesday, October 13, 2026/);
  assert.match(text, /Gathering Waters Charter School/);
  assert.match(text, /Amount: \$850\.00$/m);
  assert.doesNotMatch(text, /sign in|sign-in|portal|token_hash/i);
});

test('a group registration says how many it covers and lists them', () => {
  const text = buildResidencyEmailText({
    ...base,
    offerName: 'October residency — school group',
    amount: '$2,040.00',
    seats: 3,
    participants: [
      { first_name: 'Ada', last_name: 'Nunez', email: 'ada@example.org' },
      { first_name: 'Bo', last_name: 'Feld', email: '' },
      { first_name: '', last_name: '', email: '' },
    ],
  });
  assert.match(text, /Amount: \$2,040\.00 for 3 people/);
  assert.match(text, /Ada Nunez — ada@example\.org/);
  assert.match(text, /^ {2}Bo Feld$/m);
  assert.doesNotMatch(text, /^ {2}—/m);
});

test('an empty roster leaves the section out entirely', () => {
  assert.doesNotMatch(buildResidencyEmailText(base), /Registered:/);
});

test('a Spanish program gets a Spanish receipt, not a translated English one', () => {
  const text = buildResidencyEmailText({
    ...base,
    locale: 'es',
    firstName: 'Magnolia',
    programTitle: 'Biografía y Arte Social 2026',
    offerName: 'Curso completo · 8 sesiones',
    amount: '$175.00',
    details: [
      'Ocho miércoles, del 7 de octubre al 25 de noviembre de 2026',
      'De 7:00 a 8:30 pm, hora del Este de EE. UU.',
    ],
  });
  assert.match(text, /^Hola Magnolia:/);
  assert.match(text, /Gracias por inscribirte en Biografía y Arte Social 2026\./);
  assert.match(text, /Inscripción: Curso completo/);
  assert.match(text, /Importe: \$175\.00 USD$/m);
  assert.match(text, /Ocho miércoles, del 7 de octubre/);
  assert.doesNotMatch(text, /Dear |Thank you|Amount:|Transaction:|contact /);
});

test('an unknown locale falls back to English rather than printing nothing', () => {
  const text = buildResidencyEmailText({ ...base, locale: 'fr' });
  assert.match(text, /Dear Karen,/);
  assert.match(text, /Amount: \$850\.00$/m);
});

test('an installment receipt says what is still owed, in Spanish', () => {
  const text = buildResidencyEmailText({
    ...base,
    locale: 'es',
    firstName: 'Ana',
    programTitle: 'Biografía y Arte Social 2026',
    offerName: 'Curso completo · 2 pagos',
    amount: '$87.50',
    plan: {
      installmentCount: 2,
      firstAmount: '$87.50',
      installmentAmount: '$87.50',
      nextChargeOn: '2026-11-01',
      finalChargeOn: null,
      scheduled: true,
    },
  });
  assert.match(text, /Plan de pagos: 2 pagos mensuales/);
  assert.match(text, /Pagado hoy: \$87\.50 USD/);
  assert.match(text, /Pendiente: 1 pago de \$87\.50 USD/);
  assert.match(text, /el 1 de noviembre de 2026\./);
  assert.doesNotMatch(text, /Payment plan|Paid today|Remaining/);
});

test('a two-payment receipt does not repeat the one remaining date as "cada mes hasta"', () => {
  // cfa-register sets finalChargeOn = nextChargeOn when there are 2 installments.
  const text = buildResidencyEmailText({
    ...base,
    locale: 'es',
    plan: {
      installmentCount: 2,
      firstAmount: '$150.00',
      installmentAmount: '$150.00',
      nextChargeOn: '2027-01-02',
      finalChargeOn: '2027-01-02',
      scheduled: true,
    },
  });
  assert.match(text, /el 2 de enero de 2027\./);
  assert.doesNotMatch(text, /cada mes hasta/);
});

test('an unscheduled plan promises a schedule instead of inventing a date', () => {
  const text = buildResidencyEmailText({
    ...base,
    locale: 'es',
    plan: {
      installmentCount: 2,
      firstAmount: '$87.50',
      installmentAmount: '$87.50',
      nextChargeOn: null,
      finalChargeOn: null,
      scheduled: false,
    },
  });
  assert.match(text, /La oficina de CfA/);
  assert.match(text, /te confirmará el calendario de cobros/);
  assert.doesNotMatch(text, /Invalid Date|undefined|NaN/);
});

test('a one-payment registration has no plan section at all', () => {
  const text = buildResidencyEmailText({ ...base, locale: 'es' });
  assert.doesNotMatch(text, /Plan de pagos|Pendiente:/);
});

test('the English no-portal receipt prints a plan too', () => {
  const text = buildResidencyEmailText({
    ...base,
    plan: {
      installmentCount: 3,
      firstAmount: '$100.00',
      installmentAmount: '$100.00',
      nextChargeOn: '2026-11-09',
      finalChargeOn: '2026-12-09',
      scheduled: true,
    },
  });
  assert.match(text, /Payment plan: 3 monthly payments/);
  assert.match(text, /Remaining: 2 payments of \$100\.00/);
  assert.match(text, /on November 9, 2026 and monthly through December 9, 2026\./);
});

test('the Kairos Bridge Lectures receipt is English, one payment, and promises only the Zoom details', () => {
  const text = buildResidencyEmailText({
    ...base,
    locale: 'en',
    firstName: 'Lisl',
    programTitle: 'The Bridge Lectures with Dr. Michaela Glöckler',
    offerName: 'The Bridge Lectures · all six sessions',
    amount: '$350.00',
    details: [
      'Three Sunday seminars, each in two parts:',
      '  Sunday, January 24, 2027',
      '  Sunday, February 14, 2027',
      '  Sunday, February 21, 2027',
      'Morning part 11:00 AM - 12:30 PM EST; afternoon part 1:30 - 3:00 PM EST.',
      '',
      'The seminars are online. The Zoom details will be sent to this email address',
      'before the first session on January 24.',
    ],
  });
  assert.match(text, /^Dear Lisl,/);
  assert.match(text, /Thank you for registering for The Bridge Lectures with Dr\. Michaela Glöckler\./);
  assert.match(text, /Amount: \$350\.00$/m);
  assert.match(text, /Zoom details will be sent/);
  assert.doesNotMatch(text, /Payment plan|Remaining:|sign in|sign-in|portal|token_hash/i);
});
