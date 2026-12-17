// The few assertions the tests use, on top of node:assert.
import assert from "node:assert/strict";

const subset = (actual, wanted) =>
  Array.isArray(wanted)
    ? (assert.equal(actual.length, wanted.length), wanted.forEach((w, i) => subset(actual[i], w)))
    : wanted && typeof wanted === "object"
      ? Object.entries(wanted).forEach(([k, v]) => subset(actual[k], v))
      : assert.deepEqual(actual, wanted);

export const expect = (actual) => ({
  toBe: (v) => assert.equal(actual, v),
  toEqual: (v) => assert.deepStrictEqual(actual, v),
  toHaveLength: (n) => assert.equal(actual.length, n),
  toMatchObject: (v) => subset(actual, v),
  toContain: (v) => assert.ok(actual.includes(v), `missing ${v}`),
  toThrow: (m) => assert.throws(actual, (e) => e.message.includes(m)),
  rejects: { toThrow: (m) => assert.rejects(actual, (e) => e.message.includes(m)) },
});
