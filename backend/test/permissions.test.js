const test = require("node:test");
const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");
const { once } = require("node:events");
const { startDatabase } = require("./database");

test("permissions through the mounted API", async t => {
  process.env.JWT_SECRET = randomBytes(32).toString("hex");
  const pool = await startDatabase(t);
  const server = require("../src/app").listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise(resolve => server.close(resolve)));

  async function request(method, path, token, data) {
    return fetch(`http://127.0.0.1:${server.address().port}/api${path}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(token && { Authorization: "Bearer " + token }),
      },
      body: JSON.stringify(data),
    });
  }

  const password = "synthetic-test-password";
  async function login(email, candidate = password) {
    const res = await request("POST", "/auth/login", null, { email, password: candidate });
    assert.equal(res.status, 200);
    return res.json();
  }

  const email = "chef@example.test";
  const managerEmail = "manager@example.test";
  for (const address of [email, managerEmail]) {
    const registered = await request("POST", "/auth/register", null, {
      username: "Test User", email: address, password, role: "MANAGER",
    });
    assert.equal(registered.status, 200);
  }
  const chef = await login(email);
  assert.equal(chef.user.role, "CHEF");
  await pool.query("UPDATE users SET role = 'MANAGER' WHERE email = $1", [managerEmail]);
  const manager = await login(managerEmail);
  const profile = { username: "Synthetic", email: "new@example.test", password, role: "AUDITOR" };
  for (const [method, path] of [
    ["GET", "/users"], ["POST", "/users"], ["PUT", "/users/" + manager.user.id],
    ["DELETE", "/users/" + manager.user.id], ["PUT", `/users/${manager.user.id}/password`],
  ]) {
    assert.equal((await request(method, path, null, method === "GET" ? undefined : profile)).status, 401);
    assert.equal((await request(method, path, chef.token, method === "GET" ? undefined : profile)).status, 403);
  }
  assert.equal((await request("GET", "/users", "invalid")).status, 401);
  assert.equal((await request("GET", "/users", manager.token)).status, 200);
  const created = await request("POST", "/users", manager.token, profile);
  assert.equal(created.status, 200);
  const { user } = await created.json();
  assert.equal((await request("PUT", "/users/" + user.id, manager.token, { ...profile, role: "CHEF" })).status, 200);
  assert.equal((await request("DELETE", "/users/" + user.id, manager.token)).status, 200);
  const changed = await request("PUT", `/users/${chef.user.id}/password`, chef.token, { password: "changed-for-test" });
  assert.equal(changed.status, 200);
  assert.equal((await login(email, "changed-for-test")).user.id, chef.user.id);
  assert.equal((await request("GET", "/schedule/week", chef.token)).status, 200);
  assert.equal((await request("POST", "/schedule/tasks", chef.token, {})).status, 403);
  await pool.query("UPDATE users SET role = 'CHEF' WHERE id = $1", [manager.user.id]);
  assert.equal((await request("GET", "/users", manager.token)).status, 403);
  await pool.query("UPDATE users SET is_active = FALSE WHERE id = $1", [chef.user.id]);
  assert.equal((await request("GET", "/schedule/week", chef.token)).status, 401);
});

test("startup requires an explicit JWT signing secret", () => {
  const { spawnSync } = require("node:child_process");
  const result = spawnSync(process.execPath, ["-e", 'require("./src/auth")'], {
    cwd: require("node:path").resolve(__dirname, ".."),
    env: { ...process.env, JWT_SECRET: "" }, encoding: "utf8",
  });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Set JWT_SECRET/);
});
