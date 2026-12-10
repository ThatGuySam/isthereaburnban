import { expect, test } from "bun:test";
import { becameManual } from "./registry-diff";

const active = 'export const SOURCES: Source[] = [{ id: "cedar", mode: "full" }];';
const manual = 'export const SOURCES: Source[] = [{ id: "cedar", mode: "manual", cadence: null, error: "Publisher retired" }];';

test("only a new literal manual entry for the target changes registry mode", async () => {
  const cwd = import.meta.dir;
  expect(await becameManual(cwd, "cedar", active, `throw new Error("registry must not run"); ${manual}`)).toBe(true);
  expect(await becameManual(cwd, "cedar", manual, manual)).toBe(false);
  expect(await becameManual(cwd, "cedar", active, manual.replace('"cedar"', '"other"'))).toBe(false);
  expect(await becameManual(cwd, "cedar", active, `${active}\n/* ${manual} */`)).toBe(false);
  expect(await becameManual(cwd, "cedar", active, manual.replace('"manual"', 'someFunction()'))).toBe(false);
  expect(await becameManual(cwd, "cedar", active, manual.replace('null', '{ kind: "hourly" }'))).toBe(false);
});
