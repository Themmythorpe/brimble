import assert from "node:assert/strict";
import test from "node:test";
import { buildRoutingSnippet } from "./caddy.js";

test("buildRoutingSnippet includes health and per-deployment routes", () => {
  const s = buildRoutingSnippet(["abc", "def"]);
  assert.match(s, /handle \/__caddy_health/);
  assert.match(s, /handle_path \/p\/abc\/\*/);
  assert.match(s, /reverse_proxy deploy-abc:3000/);
  assert.match(s, /handle_path \/p\/def\/\*/);
});
