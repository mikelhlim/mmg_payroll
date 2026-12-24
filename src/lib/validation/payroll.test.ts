import { describe, expect, it } from "vitest";
import { payrollEntrySchema } from "./payroll";

const base = {
  days_worked: 5,
  days_on_leave: 0,
  overtime_days: 0,
  sleep_days: 0,
  extra_pay: 0,
  sss_loan_payment: 0,
  pagibig_loan_payment: 0,
  advance_allocations: [],
};

describe("payrollEntrySchema", () => {
  it("accepts sleep_days and overtime_days up to days_worked", () => {
    expect(
      payrollEntrySchema.safeParse({ ...base, sleep_days: 5, overtime_days: 5 }).success
    ).toBe(true);
  });

  it("accepts sleep_days greater than days_worked (independent field)", () => {
    const r = payrollEntrySchema.safeParse({ ...base, days_worked: 5, sleep_days: 8 });
    expect(r.success).toBe(true);
  });

  it("rejects overtime_days greater than days_worked", () => {
    const r = payrollEntrySchema.safeParse({ ...base, overtime_days: 6 });
    expect(r.success).toBe(false);
  });

  it("accepts extra pay of zero or more, including centavos", () => {
    for (const extra_pay of [0, 0.01, 500, 1234.56]) {
      expect(payrollEntrySchema.safeParse({ ...base, extra_pay }).success).toBe(true);
    }
  });

  it("rejects negative, non-numeric, oversized or missing extra pay", () => {
    for (const extra_pay of [-0.01, NaN, "500", 10_000_000, undefined]) {
      expect(payrollEntrySchema.safeParse({ ...base, extra_pay }).success).toBe(false);
    }
  });
});
