-- Extra pay: a one-off amount typed in during a payroll run. It is part of
-- gross pay:
--   gross_weekly_salary = weekly_salary + overtime_amount + extra_pay
-- Existing rows default to 0, so their stored gross and net stay correct.
alter table payroll_entries
  add column if not exists extra_pay numeric(12, 2) not null default 0
  check (extra_pay >= 0);
