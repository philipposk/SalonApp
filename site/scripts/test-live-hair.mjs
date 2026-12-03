import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

const { outputText } = ts.transpileModule(
  readFileSync(new URL("../src/lib/liveHair.ts", import.meta.url), "utf8"),
  { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } },
);
const lib = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`);

function landmarks({ x = .4, y = .25, dx = .2, tilt = .03 } = {}) {
  const mock = [];
  mock[10] = { x, y };
  mock[127] = { x: x - dx / 2, y: y + .1 - tilt / 2 };
  mock[356] = { x: x + dx / 2, y: y + .1 + tilt / 2 };
  return mock;
}

test("tracks forehead in pixel coordinates and mirrors camera location and tilt", () => {
  const photo = lib.faceHairPose(landmarks(), 800, 600);
  const camera = lib.faceHairPose(landmarks(), 800, 600, true);
  assert.equal(photo.x, 320);
  assert.equal(photo.y, 150);
  assert.equal(camera.x, 480);
  assert.equal(camera.y, photo.y);
  assert.equal(camera.width, photo.width);
  assert.equal(camera.angle, -photo.angle);
  assert.ok(Math.abs(photo.width - Math.hypot(160, 18)) < .00001);
});

test("copies camera movement, approaching the new fit without large jumps", () => {
  const first = lib.faceHairPose(landmarks(), 800, 600, true);
  const second = lib.faceHairPose(landmarks({ x: .46, dx: .23, tilt: -.04 }), 800, 600, true);
  const smoothed = lib.smoothHairPose(first, second);
  assert.ok(smoothed.x < first.x && smoothed.x > second.x);
  assert.ok(smoothed.angle > first.angle && smoothed.angle < second.angle);
  assert.ok(smoothed.width > first.width && smoothed.width < second.width);
  assert.equal(lib.smoothHairPose(null, second), second);
  assert.deepEqual(lib.smoothHairPose(first, { ...second, x: 100 }).x, 100);
});

test("invalid or absent geometry uses a centered, adjustable fallback", () => {
  assert.equal(lib.faceHairPose([], 800, 600), null);
  assert.equal(lib.faceHairPose(landmarks({ dx: .001 }), 800, 600), null);
  assert.equal(lib.faceHairPose(landmarks({ tilt: NaN }), 800, 600), null);
  const fallback = lib.manualHairPose(800, 600);
  assert.deepEqual([fallback.x, fallback.y, Math.round(fallback.width), fallback.angle], [400, 192, 204, 0]);
  assert.equal(new Set(lib.LIVE_HAIR_STYLES.map(wig => wig.shape)).size, 4);
});
