-- La filosofía de la libertad, winter 2027: CfA's second Spanish Explorations
-- course, taught by Eduardo Yi. Eight Tuesdays, January 19 to March 9, 2027,
-- 7:00-8:30 pm ET, online. Facts from Caitlin Rooney (2026-11-30) and Eduardo
-- (cap of 20, 2026-11-30); prices and the two-payment plan from Milan Daler
-- (2026-12-02): $300 in full, or $150 now and $150 a month later by card.
--
-- Two offers, both closing when the first session starts:
--   curso-completo          $300 at once
--   curso-completo-2-pagos  $300 in two monthly card payments of $150.
--     amount_cents is the TOTAL; cfa-register divides it by installment_count
--     and schedules payment 2 as an Authorize.Net ARB subscription a month
--     after purchase, so it always lands before the course ends on March 9.
--
-- Both offers are added INACTIVE (`active = false`). They go on sale with one
-- update at go-live, after (1) the Zoom room is in the receipt details, so a
-- late registrant still gets the link, and (2) the cap watch is in place:
-- max_seats is seats per order, not a course cap, so Eduardo's cap of 20 is
-- enforced by setting the offers inactive again at 20 registrations.
--
--   update public.program_offers set active = true
--   where program_id = (select id from public.programs
--     where platform = 'native' and platform_id = 'filosofia-de-la-libertad-2027');
--
-- Rollback: delete the two offer rows and the program row.

insert into public.programs (
  client_id, name, year, format, platform, platform_id, tag, instructor, start_date, end_date
)
values (
  '22500cd6-052a-42ff-a0cb-4f3ba9125dfd',
  'La filosofía de la libertad 2027',
  2027,
  'online',
  'native',
  'filosofia-de-la-libertad-2027',
  'filosofia-de-la-libertad-2027',
  'Eduardo Yi',
  date '2027-01-19',
  date '2027-03-09'
)
on conflict (client_id, platform, platform_id) do nothing;

insert into public.program_offers (
  client_id, program_id, code, name, description,
  amount_cents, currency, seat_count, access_scope, installment_count,
  per_seat, min_seats, max_seats, active, ends_at
)
select
  program.client_id, program.id, offer.code, offer.name, offer.description,
  offer.amount_cents, 'USD', 1, 'all', offer.installment_count,
  false, 1, 1, false,
  timestamptz '2027-01-19 19:00:00-05'
from public.programs program
cross join (values
  (
    'curso-completo',
    'Curso completo · pago único',
    'Las ocho sesiones en vivo por Zoom con Eduardo Yi, pagadas de una vez.',
    30000, 1
  ),
  (
    'curso-completo-2-pagos',
    'Curso completo · 2 pagos',
    'Las mismas ocho sesiones, en dos pagos mensuales iguales: el primero hoy y el segundo un mes después, con cargo automático a la misma tarjeta.',
    30000, 2
  )
) as offer(code, name, description, amount_cents, installment_count)
where program.client_id = '22500cd6-052a-42ff-a0cb-4f3ba9125dfd'
  and program.platform = 'native'
  and program.platform_id = 'filosofia-de-la-libertad-2027'
on conflict (program_id, code) do nothing;
