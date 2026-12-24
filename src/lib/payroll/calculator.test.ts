import { describe, expect, it } from "vitest";
import { computePayroll, type PayrollInputs, type PayrollRates } from "./calculator";
import { toCentavos } from "@/lib/money";

// A realistic-ish PH daily-wage employee.
const rates: PayrollRates = {
  dailyWageCentavos: toCentavos(610), // ₱610/day
  foodAllowancePerDayCentavos: toCentavos(80), // ₱80/day
  sleepAllowancePerDayCentavos: toCentavos(50), // ₱50/sleep day
  overtimeFeeCentavos: toCentavos(150), // ₱150/OT day
};

const noDeductions: Omit<
  PayrollInputs,
  "daysWorked" | "daysOnLeave" | "overtimeDays" | "sleepDays"
> = {
  extraPayCentavos: 0,
  sssLoanPaymentCentavos: 0,
  pagibigLoanPaymentCentavos: 0,
  advancePaymentsCentavos: [],
};

describe("computePayroll — earnings", () => {
  it("computes food/base allowances from days worked and sleep allowance from sleep days", () => {
    const r = computePayroll(rates, {
      daysWorked: 6,
      daysOnLeave: 0,
      overtimeDays: 0,
      sleepDays: 6,
      ...noDeductions,
    });
    expect(r.totalFoodAllowanceCentavos).toBe(toCentavos(480)); // 6 × 80
    expect(r.totalSleepAllowanceCentavos).toBe(toCentavos(300)); // 6 sleep days × 50
    expect(r.baseWageCentavos).toBe(toCentavos(3660)); // 6 × 610
    expect(r.weeklySalaryCentavos).toBe(toCentavos(4440)); // 3660 + 480 + 300
    expect(r.overtimeAmountCentavos).toBe(0);
    expect(r.grossWeeklySalaryCentavos).toBe(toCentavos(4440));
    expect(r.netWeeklyPayCentavos).toBe(toCentavos(4440));
    expect(r.isNetNegative).toBe(false);
  });

  it("sleep days are independent of days worked (can differ)", () => {
    const r = computePayroll(rates, {
      daysWorked: 6,
      daysOnLeave: 0,
      overtimeDays: 0,
      sleepDays: 4, // slept fewer nights than days worked
      ...noDeductions,
    });
    expect(r.totalSleepAllowanceCentavos).toBe(toCentavos(200)); // 4 × 50, not 6 × 50
    expect(r.baseWageCentavos).toBe(toCentavos(3660)); // unaffected: 6 × 610
  });

  it("sleep days may exceed days worked — no cap, unlike overtime days", () => {
    const r = computePayroll(rates, {
      daysWorked: 5,
      daysOnLeave: 0,
      overtimeDays: 0,
      sleepDays: 8, // slept more nights than days worked this period
      ...noDeductions,
    });
    expect(r.totalSleepAllowanceCentavos).toBe(toCentavos(400)); // 8 × 50
    expect(r.baseWageCentavos).toBe(toCentavos(3050)); // unaffected: 5 × 610
  });

  it("adds overtime as overtime_days × fixed daily overtime fee", () => {
    const r = computePayroll(rates, {
      daysWorked: 6,
      daysOnLeave: 0,
      overtimeDays: 2,
      sleepDays: 6,
      ...noDeductions,
    });
    expect(r.overtimeAmountCentavos).toBe(toCentavos(300)); // 2 × 150
    // Food is paid on regular days only: (6 − 2) × 80 = 320.
    expect(r.totalFoodAllowanceCentavos).toBe(toCentavos(320));
    // base 3660 + food 320 + sleep 300 = 4280; + OT 300 = 4580.
    expect(r.grossWeeklySalaryCentavos).toBe(toCentavos(4580));
  });

  it("pays food allowance only on non-overtime days (worked − overtime)", () => {
    const r = computePayroll(rates, {
      daysWorked: 5,
      daysOnLeave: 0,
      overtimeDays: 2,
      sleepDays: 5,
      ...noDeductions,
    });
    expect(r.totalFoodAllowanceCentavos).toBe(toCentavos(240)); // (5 − 2) × 80
    expect(r.totalSleepAllowanceCentavos).toBe(toCentavos(250)); // sleep unaffected by OT: 5 × 50
  });

  it("does not pay leave days — only days worked are paid", () => {
    const worked = computePayroll(rates, {
      daysWorked: 4,
      daysOnLeave: 2,
      overtimeDays: 0,
      sleepDays: 4,
      ...noDeductions,
    });
    expect(worked.baseWageCentavos).toBe(toCentavos(2440)); // 4 × 610, leave ignored
    expect(worked.weeklySalaryCentavos).toBe(toCentavos(2960)); // 2440 + 320 + 200
  });

  it("supports fractional (half) days without float drift", () => {
    const r = computePayroll(rates, {
      daysWorked: 5.5,
      daysOnLeave: 0,
      overtimeDays: 0,
      sleepDays: 5.5,
      ...noDeductions,
    });
    expect(r.baseWageCentavos).toBe(toCentavos(3355)); // 5.5 × 610
    expect(r.totalFoodAllowanceCentavos).toBe(toCentavos(440)); // 5.5 × 80
  });
});

describe("computePayroll — deductions & net", () => {
  it("subtracts loans and advances (no statutory contributions)", () => {
    const r = computePayroll(rates, {
      daysWorked: 6,
      daysOnLeave: 0,
      overtimeDays: 1,
      sleepDays: 6,
      extraPayCentavos: 0,
      sssLoanPaymentCentavos: toCentavos(200),
      pagibigLoanPaymentCentavos: toCentavos(150),
      advancePaymentsCentavos: [toCentavos(250), toCentavos(100)],
    });
    // food = (6 − 1) × 80 = 400; base 3660 + 400 + sleep 300 = 4360; + OT 150 = 4510.
    expect(r.grossWeeklySalaryCentavos).toBe(toCentavos(4510));
    expect(r.totalLoanPaymentsCentavos).toBe(toCentavos(350)); // 200+150
    expect(r.totalAdvanceDeductionCentavos).toBe(toCentavos(350)); // 250+100
    expect(r.totalDeductionsCentavos).toBe(toCentavos(700));
    expect(r.netWeeklyPayCentavos).toBe(toCentavos(3810)); // 4510 - 700
    expect(r.isNetNegative).toBe(false);
  });

  it("flags a genuinely negative net so the UI can alert and block finalize", () => {
    const r = computePayroll(rates, {
      daysWorked: 1,
      daysOnLeave: 0,
      overtimeDays: 0,
      sleepDays: 1,
      ...noDeductions,
      sssLoanPaymentCentavos: toCentavos(5000), // wipes out the small week
    });
    expect(r.netWeeklyPayCentavos).toBeLessThan(0);
    expect(r.isNetNegative).toBe(true);
  });

  it("treats exactly-zero net as fine — only a negative net is flagged", () => {
    const r = computePayroll(rates, {
      daysWorked: 1,
      daysOnLeave: 0,
      overtimeDays: 0,
      sleepDays: 1,
      ...noDeductions,
      // gross for 1 day = 610 + 80 + 50 = 740
      sssLoanPaymentCentavos: toCentavos(740),
    });
    expect(r.netWeeklyPayCentavos).toBe(0);
    expect(r.isNetNegative).toBe(false);
  });

  it("never lets negative inputs increase pay", () => {
    const r = computePayroll(rates, {
      daysWorked: -3,
      daysOnLeave: 0,
      overtimeDays: -1,
      sleepDays: -2,
      ...noDeductions,
      sssLoanPaymentCentavos: -100,
    });
    expect(r.baseWageCentavos).toBe(0);
    expect(r.overtimeAmountCentavos).toBe(0);
    expect(r.totalSleepAllowanceCentavos).toBe(0);
    expect(r.netWeeklyPayCentavos).toBe(0);
  });
});

describe("computePayroll — extra pay", () => {
  // 6 days, 1 OT, 6 sleep: base 3660 + food 400 + sleep 300 = 4360; + OT 150 = 4510.
  const week = { daysWorked: 6, daysOnLeave: 0, overtimeDays: 1, sleepDays: 6 };

  it("adds extra pay to gross and net, on top of salary and overtime", () => {
    const r = computePayroll(rates, {
      ...week,
      ...noDeductions,
      extraPayCentavos: toCentavos(500),
    });
    expect(r.extraPayCentavos).toBe(toCentavos(500));
    expect(r.weeklySalaryCentavos).toBe(toCentavos(4360)); // extra pay is not salary
    expect(r.overtimeAmountCentavos).toBe(toCentavos(150));
    expect(r.grossWeeklySalaryCentavos).toBe(toCentavos(5010));
    expect(r.netWeeklyPayCentavos).toBe(toCentavos(5010));
  });

  it("deducts loans and advances from the gross that includes extra pay", () => {
    const r = computePayroll(rates, {
      ...week,
      extraPayCentavos: toCentavos(500),
      sssLoanPaymentCentavos: toCentavos(200),
      pagibigLoanPaymentCentavos: toCentavos(150),
      advancePaymentsCentavos: [toCentavos(250), toCentavos(100)],
    });
    expect(r.totalDeductionsCentavos).toBe(toCentavos(700)); // unchanged by extra pay
    expect(r.netWeeklyPayCentavos).toBe(toCentavos(4310)); // 5010 − 700
  });

  it("can turn a negative net into a positive one", () => {
    const inputs = { ...week, ...noDeductions, sssLoanPaymentCentavos: toCentavos(4600) };
    expect(computePayroll(rates, inputs).isNetNegative).toBe(true); // 4510 − 4600
    const r = computePayroll(rates, { ...inputs, extraPayCentavos: toCentavos(90) });
    expect(r.netWeeklyPayCentavos).toBe(0);
    expect(r.isNetNegative).toBe(false);
  });

  it("is payable on its own when no days were worked", () => {
    const r = computePayroll(rates, {
      daysWorked: 0,
      daysOnLeave: 6,
      overtimeDays: 0,
      sleepDays: 0,
      ...noDeductions,
      extraPayCentavos: toCentavos(750),
    });
    expect(r.grossWeeklySalaryCentavos).toBe(toCentavos(750));
    expect(r.netWeeklyPayCentavos).toBe(toCentavos(750));
  });

  it("never lets a negative extra pay reduce gross", () => {
    const r = computePayroll(rates, { ...week, ...noDeductions, extraPayCentavos: -100_000 });
    expect(r.extraPayCentavos).toBe(0);
    expect(r.grossWeeklySalaryCentavos).toBe(toCentavos(4510));
  });
});
