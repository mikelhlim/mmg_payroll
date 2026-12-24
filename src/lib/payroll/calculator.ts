/**
 * Pure weekly payroll calculator. No I/O, no side effects — every amount is
 * integer centavos (see ../money.ts). This is the single source of truth for
 * the payroll math and is exercised directly by calculator.test.ts.
 *
 * Business rules (confirmed with the client):
 *   total_food_allowance  = (days_worked − overtime_days) × food_allowance_per_day
 *   total_sleep_allowance = sleep_days × sleep_allowance_per_day  (sleep_days
 *                           is entered independently from days worked)
 *   base_wage             = days_worked × daily_wage
 *   weekly_salary         = base_wage + total_food_allowance + total_sleep_allowance
 *   overtime_amount       = overtime_days × overtime_fee   (fixed daily OT fee)
 *   extra_pay             = one-off amount typed in during the run (never negative)
 *   gross_weekly_salary   = weekly_salary + overtime_amount + extra_pay
 *   total_deductions      = SSS loan + PagIBIG loan + Σ advances
 *   net_weekly_pay        = gross_weekly_salary − total_deductions
 *   Leave is unpaid (only days worked are paid); leave days are tracked
 *   for reporting but never enter the pay math. Statutory government
 *   contributions are not modeled — the client no longer collects them.
 *   overtime_days can never exceed days_worked (enforced by the caller — see
 *   validation/payroll.ts and the DB CHECK constraints). sleep_days has no
 *   such cap — it's independent of days_worked and may exceed it.
 *   net_weekly_pay = 0 is a normal, allowed outcome; only < 0 blocks finalize.
 */
import { multiplyCentavos, sumCentavos } from "@/lib/money";

export interface PayrollRates {
  /** Fixed daily wage, in centavos. */
  dailyWageCentavos: number;
  /** Food allowance per day worked, in centavos. */
  foodAllowancePerDayCentavos: number;
  /** Sleep allowance per sleep day, in centavos. */
  sleepAllowancePerDayCentavos: number;
  /** Fixed daily overtime fee, in centavos. */
  overtimeFeeCentavos: number;
}

export interface PayrollInputs {
  /** Days worked in the period (may be fractional, e.g. 5.5). */
  daysWorked: number;
  /** Days on (unpaid) leave — tracked, does not affect pay. */
  daysOnLeave: number;
  /** Number of overtime days rendered (may be fractional). */
  overtimeDays: number;
  /** Number of sleep days — independent of days worked (may be fractional). */
  sleepDays: number;
  /** One-off additional pay for this week, in centavos. Added to gross. */
  extraPayCentavos: number;

  // Deductions in centavos. These are the final, user-adjusted values;
  // loan/advance amounts are expected to already be capped at their balances
  // by the caller, but the calculator never produces a value below zero.
  sssLoanPaymentCentavos: number;
  pagibigLoanPaymentCentavos: number;
  /** One entry per advance being deducted this week, in centavos. */
  advancePaymentsCentavos: number[];
}

export interface PayrollResult {
  totalFoodAllowanceCentavos: number;
  totalSleepAllowanceCentavos: number;
  baseWageCentavos: number;
  weeklySalaryCentavos: number;
  overtimeAmountCentavos: number;
  extraPayCentavos: number;
  grossWeeklySalaryCentavos: number;
  totalLoanPaymentsCentavos: number;
  totalAdvanceDeductionCentavos: number;
  totalDeductionsCentavos: number;
  netWeeklyPayCentavos: number;
  /** True when net < 0 — the UI must alert and block finalize. Net = 0 is fine. */
  isNetNegative: boolean;
}

const nonNeg = (n: number) => Math.max(0, Math.round(n || 0));

export function computePayroll(rates: PayrollRates, inputs: PayrollInputs): PayrollResult {
  const daysWorked = Math.max(0, inputs.daysWorked || 0);
  const overtimeDays = Math.max(0, inputs.overtimeDays || 0);
  const sleepDays = Math.max(0, inputs.sleepDays || 0);

  // Food allowance is paid on regular days only: days_worked − overtime_days.
  const foodDays = Math.max(0, daysWorked - overtimeDays);
  const totalFoodAllowanceCentavos = multiplyCentavos(
    nonNeg(rates.foodAllowancePerDayCentavos),
    foodDays
  );
  const totalSleepAllowanceCentavos = multiplyCentavos(
    nonNeg(rates.sleepAllowancePerDayCentavos),
    sleepDays
  );
  const baseWageCentavos = multiplyCentavos(nonNeg(rates.dailyWageCentavos), daysWorked);

  const weeklySalaryCentavos =
    baseWageCentavos + totalFoodAllowanceCentavos + totalSleepAllowanceCentavos;

  const overtimeAmountCentavos = multiplyCentavos(nonNeg(rates.overtimeFeeCentavos), overtimeDays);

  const extraPayCentavos = nonNeg(inputs.extraPayCentavos);

  const grossWeeklySalaryCentavos =
    weeklySalaryCentavos + overtimeAmountCentavos + extraPayCentavos;

  const totalLoanPaymentsCentavos = sumCentavos([
    nonNeg(inputs.sssLoanPaymentCentavos),
    nonNeg(inputs.pagibigLoanPaymentCentavos),
  ]);

  const totalAdvanceDeductionCentavos = sumCentavos(
    (inputs.advancePaymentsCentavos ?? []).map(nonNeg)
  );

  const totalDeductionsCentavos = totalLoanPaymentsCentavos + totalAdvanceDeductionCentavos;

  const netWeeklyPayCentavos = grossWeeklySalaryCentavos - totalDeductionsCentavos;

  return {
    totalFoodAllowanceCentavos,
    totalSleepAllowanceCentavos,
    baseWageCentavos,
    weeklySalaryCentavos,
    overtimeAmountCentavos,
    extraPayCentavos,
    grossWeeklySalaryCentavos,
    totalLoanPaymentsCentavos,
    totalAdvanceDeductionCentavos,
    totalDeductionsCentavos,
    netWeeklyPayCentavos,
    isNetNegative: netWeeklyPayCentavos < 0,
  };
}
