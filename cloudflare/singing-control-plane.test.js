import test from "node:test";
import assert from "node:assert/strict";
import { isValidAudioContentLength } from "./singing-control-plane.js";

const limit = 80 * 1024 * 1024;

test("accepts a positive decimal byte count within the limit", () => {
  assert.equal(isValidAudioContentLength("1", limit), true);
  assert.equal(isValidAudioContentLength(String(limit), limit), true);
});

test("rejects empty, zero, malformed and non-decimal lengths", () => {
  for (const value of ["", "0", "-1", "1.5", "1e3", "12x", " 12", "12 "]) {
    assert.equal(isValidAudioContentLength(value, limit), false, value);
  }
  assert.equal(isValidAudioContentLength(null, limit), false);
});

test("rejects values above the configured limit and unsafe integers", () => {
  assert.equal(isValidAudioContentLength(String(limit + 1), limit), false);
  assert.equal(isValidAudioContentLength("9007199254740992", limit), false);
});
