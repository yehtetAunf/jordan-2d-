const TIMES = [
  "09:00 AM", "11:00 AM",
  "01:00 PM", "03:00 PM",
  "05:00 PM", "07:00 PM",
  "09:00 PM", "11:00 PM"
];

function json(data, status = 200, headers = {}) {
  return Response.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store",
      ...headers
    }
  });
}

async function hash(value) {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value)
  );
  return Array.from(new Uint8Array(bytes))
    .map(b => b.toString(16).padStart(2, "0"))
    .join("");
}

async function sessionHash(request) {
  const cookie = request.headers.get("Cookie") || "";
  const token = cookie.match(
    /(?:^|;\s*)admin_token=([a-f0-9]{64})(?:;|$)/
  )?.[1];

  return token ? await hash(token) : null;
}

async function isAdmin(request, env) {
  const token = await sessionHash(request);
  if (!token) return false;

  const session = await env.DB.prepare(
    `SELECT id FROM admin_sessions
     WHERE token_hash = ?
     AND expires_at > ?`
  ).bind(token, new Date().toISOString()).first();

  return !!session;
}

function today() {
  return new Date(Date.now() + 23400000)
    .toISOString().slice(0, 10);
}

function validDate(date) {
  if (typeof date !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return false;
  }

  const d = new Date(date + "T00:00:00Z");
  return !isNaN(d.getTime()) &&
    d.toISOString().slice(0, 10) === date;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method;

    try {
      if (path === "/api/health") {
        await env.DB.prepare("SELECT 1").first();

        return json({
          app: "JORDAN 2D",
          status: "online",
          database: "connected"
        });
      }

      if (path.startsWith("/api/") &&
          method === "POST" &&
          request.headers.get("Origin") !== url.origin) {
        return json({ error: "Forbidden" }, 403);
      }

      // ADMIN LOGIN
      if (path === "/api/admin/login" &&
          method === "POST") {

        if (!env.ADMIN_PASSWORD) {
          return json({
            error: "Admin secret missing"
          }, 503);
        }

        const { password } = await request.json();

        if (typeof password !== "string" ||
            password.length > 1024) {
          return json({ error: "Invalid password" }, 400);
        }

        const actual = new Uint8Array(
          await crypto.subtle.digest(
            "SHA-256",
            new TextEncoder().encode(password)
          )
        );

        const expected = new Uint8Array(
          await crypto.subtle.digest(
            "SHA-256",
            new TextEncoder().encode(env.ADMIN_PASSWORD)
          )
        );

        if (!crypto.subtle.timingSafeEqual(actual, expected)) {
          return json({
            error: "Incorrect password"
          }, 401);
        }

        const token = Array.from(
          crypto.getRandomValues(new Uint8Array(32))
        ).map(b => b.toString(16).padStart(2, "0"))
          .join("");

        const expires = new Date(
          Date.now() + 8 * 60 * 60 * 1000
        ).toISOString();

        await env.DB.prepare(
          "DELETE FROM admin_sessions WHERE expires_at <= ?"
        ).bind(new Date().toISOString()).run();

        await env.DB.prepare(
          `INSERT INTO admin_sessions
           (token_hash, expires_at)
           VALUES (?, ?)`
        ).bind(await hash(token), expires).run();

        return json({ success: true }, 200, {
          "Set-Cookie":
            `admin_token=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=28800`
        });
      }

      // CHECK ADMIN SESSION
      if (path === "/api/admin/session" &&
          method === "GET") {
        return json({
          authenticated: await isAdmin(request, env)
        });
      }

      // ADMIN LOGOUT
      if (path === "/api/admin/logout" &&
          method === "POST") {

        const token = await sessionHash(request);

        if (token) {
          await env.DB.prepare(
            "DELETE FROM admin_sessions WHERE token_hash = ?"
          ).bind(token).run();
        }

        return json({ success: true }, 200, {
          "Set-Cookie":
            "admin_token=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0"
        });
      }

      // MANUAL RESULT
      if (path === "/api/admin/result" &&
          method === "POST") {

        if (!await isAdmin(request, env)) {
          return json({ error: "Unauthorized" }, 401);
        }

        const body = await request.json();
        const date = body.result_date;
        const round = Number(body.round_number);
        const number = body.result_number;

        if (!validDate(date) ||
            !Number.isInteger(round) ||
            round < 1 || round > 8 ||
            typeof number !== "string" ||
            !/^\d{2}$/.test(number)) {

          return json({
            error: "Invalid result data"
          }, 400);
        }

        await env.DB.prepare(
          `INSERT INTO results
           (result_date, round_number,
            result_time, result_number)
           VALUES (?, ?, ?, ?)
           ON CONFLICT(result_date, round_number)
           DO UPDATE SET
           result_number = excluded.result_number,
           result_time = excluded.result_time`
        ).bind(
          date, round, TIMES[round - 1], number
        ).run();

        return json({
          success: true,
          message: "Result saved"
        });
      }

      // DAILY RESULTS AND HISTORY
      if (path === "/api/results" &&
          method === "GET") {

        const date =
          url.searchParams.get("date") || today();

        if (!validDate(date)) {
          return json({ error: "Invalid date" }, 400);
        }

        const data = await env.DB.prepare(
          `SELECT result_date, round_number,
                  result_time, result_number
           FROM results
           WHERE result_date = ?
           ORDER BY round_number ASC`
        ).bind(date).all();

        return json({
          date,
          results: data.results
        });
      }

      // LATEST RESULT
      if (path === "/api/latest" &&
          method === "GET") {

        const result = await env.DB.prepare(
          `SELECT result_date, round_number,
                  result_time, result_number
           FROM results
           WHERE result_date <= ?
           ORDER BY result_date DESC,
                    round_number DESC
           LIMIT 1`
        ).bind(today()).first();

        return json({ result });
      }

      // AUTO API STATUS
      if (path === "/api/admin/auto" &&
          method === "GET") {

        if (!await isAdmin(request, env)) {
          return json({ error: "Unauthorized" }, 401);
        }

        return json({
          enabled: false,
          status: "API not configured"
        });
      }

      if (path.startsWith("/api/")) {
        return json({ error: "Not found" }, 404);
      }

      return env.ASSETS.fetch(request);

    } catch (error) {
      return json({
        error: "Server error"
      }, 500);
    }
  }
};
