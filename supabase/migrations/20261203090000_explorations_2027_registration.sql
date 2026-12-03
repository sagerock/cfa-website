-- Explorations 2027 native registration (jax-items #5191/#5505). Branch explorations-2027-preview;
-- NOT APPLIED until the checkout is mounted, tested and reviewed. Tuition $975 / 10 x $115 confirmed by Milan and Caitlin 2026-12-02.
--
-- Explorations Spring 2027 / Fall 2027, Deborah's answers via Caitlin (thread
-- "Fwd: response", 2026-11-30): tuition was $950 or 10 x $99; CHANGED by Caitlin
-- 2026-11-30 17:23 ET (thread 1a22e583d8bcbd08, item 7) to $975 or 10 x $115 ($1,150 plan
-- total). Milan to confirm amounts before activation (updated by #5505, 2026-12-02),
-- registration opens 2026-11-30, closes 2027-08-27; participant picks Spring
-- or Fall. Codes come from Deborah (Building Bridges, partner schools 8+);
-- scholarships on request. Payment plan follows 20260902150900_starlight_payment_plan.sql
-- (installment_count on the offer; first installment charged now, rest ARB).
--
-- One program per group so rosters, attendance and Zoom stay separate.
-- Dates from the preview program page (Deborah's 2027-28 schedule): spring opens 2027-03-20, fall 2027-08-28, both end 2028-05-13
-- (Spring recorded sessions open Apr 1 and May 1; Torin keynote live Mar 20 2027).
-- Unpublished until Caitlin's word: register page stays noindex and unlinked
-- from the links page/program page on main; offers active so the preview works.
-- QuickBooks item mapping needed for both offers (see DESK-NOTES 10/30: an
-- unmapped 'plan' offer holds the auto-invoice).

insert into public.programs (
  client_id, name, year, format, platform, platform_id, tag, instructor, start_date, end_date
)
values
  ('22500cd6-052a-42ff-a0cb-4f3ba9125dfd', 'Explorations Spring 2027', 2027, 'online', 'native',
   'explorations-spring-2027', 'explorations-spring-2027', 'Deborah Dornemann',
   date '2027-03-20', date '2028-05-13'),
  ('22500cd6-052a-42ff-a0cb-4f3ba9125dfd', 'Explorations Fall 2027', 2027, 'online', 'native',
   'explorations-fall-2027', 'explorations-fall-2027', 'Deborah Dornemann',
   date '2027-08-28', date '2028-05-13')
on conflict (client_id, platform, platform_id) do nothing;

insert into public.program_offers (
  client_id, program_id, code, name, description,
  amount_cents, discount_exempt_cents, currency, seat_count, access_scope, installment_count,
  per_seat, min_seats, max_seats, active, ends_at
)
select program.client_id, program.id, o.code, o.name, o.description,
  o.amount_cents, 0, 'USD', 1, 'all', o.installments, false, 1, 1, true,
  timestamptz '2027-08-27 23:59:00-04'
from public.programs program
join (values
  ('full', 'Tuition, paid in full', 'Explorations tuition, $975 paid at registration.', 97500, 1),
  ('plan', 'Tuition, 10 monthly payments of $115', 'Explorations tuition in 10 monthly payments of $115 ($1,150 total).', 115000, 10)
) as o(code, name, description, amount_cents, installments) on true
where program.client_id = '22500cd6-052a-42ff-a0cb-4f3ba9125dfd'
  and program.platform = 'native'
  and program.platform_id in ('explorations-spring-2027', 'explorations-fall-2027')
on conflict (program_id, code) do nothing;
