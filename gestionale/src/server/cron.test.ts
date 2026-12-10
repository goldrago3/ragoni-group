import { describe, expect, it } from "vitest";
import { chiamataDelCron } from "./cron";

const SEGRETO = "s".repeat(40);

describe("chiamate dei lavori pianificati", () => {
  it("passa solo il segreto giusto, nell'intestazione Bearer", () => {
    expect(chiamataDelCron(`Bearer ${SEGRETO}`, SEGRETO)).toBe(true);
    expect(chiamataDelCron(`Bearer ${SEGRETO}x`, SEGRETO)).toBe(false);
    expect(chiamataDelCron(SEGRETO, SEGRETO)).toBe(false);
    expect(chiamataDelCron(null, SEGRETO)).toBe(false);
  });

  it("senza un segreto configurato, o con uno corto, non passa niente", () => {
    expect(chiamataDelCron("Bearer ", undefined)).toBe(false);
    expect(chiamataDelCron("Bearer ", "")).toBe(false);
    expect(chiamataDelCron("Bearer corto", "corto")).toBe(false);
  });
});
