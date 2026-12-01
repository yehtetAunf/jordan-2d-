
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

async function control(env) {
  const now = new Date(Date.now()+23400000).toISOString();
  const day=now.slice(0,10), hour=Number(now.slice(11,13));
  await env.DB.prepare("UPDATE live_control SET enabled=1 WHERE id=1 AND enabled=0 AND auto_open=1 AND off_date<? AND ?>=8").bind(day,hour).run();
  const c=await env.DB.prepare('SELECT * FROM live_control WHERE id=1').first();
  return {...c, day, mode:c.enabled?'live':c.off_date===day?'paused':'closed'};
}

export default {
  async scheduled(event, env) {
    await env.DB.prepare("DELETE FROM viewer_sessions WHERE last_seen <= ?").bind(Date.now()-60000).run().catch(e=>console.error("Viewer cleanup",e));
    await env.DB.prepare("UPDATE simulation_results SET status='published' WHERE status='scheduled' AND publish_at<=?").bind(new Date(event.scheduledTime).toISOString()).run();
  },

  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method;

    // APK DOWNLOAD LINK
    if (path === "/download" || path === "/download/") {
      if (method !== "GET" && method !== "HEAD") {
        return new Response("Method not allowed", {
          status: 405
        });
      }

      return new Response(null, {
        status: 302,
        headers: {
          "Location": "https://github.com/yehtetAunf/JORDAN-2D-APK/releases/download/v1.0.0/app-debug.apk",
          "Cache-Control": "no-store"
        }
      });
    }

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

      // Anonymous active browser sessions (not unique people).
      if (path === "/api/viewers" && (method === "GET" || method === "POST")) {
        const now = Date.now();
        if (method === "POST" && !await isAdmin(request, env)) {
          const { id } = await request.json();
          if (typeof id !== "string" || !/^[a-f0-9-]{36}$/.test(id)) return json({error:"Invalid session"},400);
          await env.DB.prepare("INSERT INTO viewer_sessions (id,last_seen) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET last_seen=excluded.last_seen").bind(id,now).run();
        }
        const row = await env.DB.prepare("SELECT COUNT(*) AS count FROM viewer_sessions WHERE last_seen > ?").bind(now-30000).first();
        return json({count:Number(row.count)});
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

      // Clearly labeled simulation data, separate from legacy results.
      if (path === "/api/admin/schedules" && method === "GET") {
        if (!await isAdmin(request, env)) return json({error:"Unauthorized"},401);
        const date = url.searchParams.get("date") || today();
        if (!validDate(date)) return json({error:"Invalid date"},400);
        const data = await env.DB.prepare("SELECT * FROM simulation_results WHERE result_date=? ORDER BY round_number").bind(date).all();
        return json({results:data.results});
      }

      if (path === "/api/admin/result" && method === "POST") {
        if (!await isAdmin(request, env)) return json({error:"Unauthorized"},401);
        const b = await request.json();
        const date=b.result_date, round=Number(b.round_number);

        if (!validDate(date)||!Number.isInteger(round)||round<1||round>8) {
          return json({error:"Invalid date or round"},400);
        }

        if (b.action === "undo") {
          await env.DB.prepare("UPDATE simulation_results SET status='draft' WHERE result_date=? AND round_number=?").bind(date,round).run();
          return json({success:true});
        }

        if (b.action === 'history') {
          if (date >= today() || typeof b.result_number !== 'string' || !/^\d{2}$/.test(b.result_number)) {
            return json({error:'Choose a past date and two digits'},400);
          }

          const at=new Date(Date.parse(date+'T'+String(9+(round-1)*2).padStart(2,'0')+':00:00+06:30')).toISOString();

          await env.DB.prepare(`INSERT INTO simulation_results VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(result_date,round_number) DO UPDATE SET result_number=excluded.result_number,set_value=excluded.set_value,market_value=excluded.market_value,status=excluded.status,publish_at=excluded.publish_at`).bind(date,round,TIMES[round-1],b.result_number,'','','published',at).run();

          return json({success:true});
        }

        const s=String(b.set_value??'').trim(), v=String(b.market_value??'').trim();

        if (!/^\d{1,15}\.\d{2}$/.test(s)||!/^\d{1,15}\.\d{2}$/.test(v)) {
          return json({error:"Enter SET and VALUE with two decimals"},400);
        }

        const number=s.slice(-1)+v.split('.')[0].slice(-1);

        if (typeof number!=="string"||!/^\d{2}$/.test(number)) {
          return json({error:"Invalid number"},400);
        }

        const hour=9+(round-1)*2;
        const at=new Date(Date.parse(date+'T'+String(hour).padStart(2,'0')+':00:00+06:30')).toISOString();
        const status=b.action==='publish'?'published':b.auto===true?'scheduled':'draft';

        await env.DB.prepare(`INSERT INTO simulation_results VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(result_date,round_number) DO UPDATE SET result_number=excluded.result_number,set_value=excluded.set_value,market_value=excluded.market_value,status=excluded.status,publish_at=excluded.publish_at`).bind(date,round,TIMES[round-1],number,s,v,status,at).run();

        return json({success:true});
      }

      if (path === "/api/results" && method === "GET") {
        const date=url.searchParams.get("date")||today();

        if (!validDate(date)) {
          return json({error:"Invalid date"},400);
        }

        const data=await env.DB.prepare("SELECT * FROM simulation_results WHERE result_date=? AND (status='published' OR (status='scheduled' AND publish_at<=?)) ORDER BY round_number").bind(date,new Date().toISOString()).all();

        return json({
          date,
          results:data.results,
          source:"simulation"
        });
      }

      if (path === "/api/time" && method === "GET") {
        return json({server_time:Date.now()});
      }

      if (path === '/api/admin/live-control') {
        if (!await isAdmin(request,env)) {
          return json({error:'Unauthorized'},401);
        }

        if (method==='POST') {
          const b=await request.json();
          const c=await control(env);

          if (typeof b.auto_open==='boolean') {
            await env.DB.prepare('UPDATE live_control SET auto_open=? WHERE id=1').bind(Number(b.auto_open)).run();
          }

          if (typeof b.enabled==='boolean') {
            await env.DB.prepare('UPDATE live_control SET enabled=?,off_date=? WHERE id=1').bind(Number(b.enabled),b.enabled?'':c.day).run();
          }
        }

        const c=await control(env);

        return json({
          enabled:!!c.enabled,
          auto_open:!!c.auto_open,
          mode:c.mode
        });
      }

      if (path === "/api/latest" && method === "GET") {
        const c=await control(env);

        if(c.mode==='closed') {
          return json({
            result:null,
            mode:'closed',
            auto_open:!!c.auto_open,
            server_time:Date.now()
          });
        }

        if(c.mode==='paused') {
          const saved=c.snapshot?JSON.parse(c.snapshot):null;

          return json({
            result:saved,
            mode:'paused',
            auto_open:!!c.auto_open,
            server_time:Date.now()
          });
        }

        const now = new Date();
        const start = new Date(now.getTime()-180000).toISOString();
        const at = now.toISOString();

        const row = await env.DB.prepare("SELECT * FROM simulation_results WHERE status IN ('scheduled','published') AND publish_at<=? AND publish_at>? ORDER BY publish_at DESC LIMIT 1").bind(at,start).first();

        if (row) {
          const result={
            ...row,
            source:'simulation',
            ends_at:new Date(Date.parse(row.publish_at)+180000).toISOString()
          };

          await env.DB.prepare('UPDATE live_control SET snapshot=? WHERE id=1 AND enabled=1').bind(JSON.stringify(result)).run();

          return json({
            result,
            mode:'live',
            source:'simulation',
            server_time:Date.now()
          });
        }

        let response, data;

        try {
          response = await fetch(
            'https://api.exchange.coinbase.com/products/BTC-USD/ticker',
            {signal:AbortSignal.timeout(4500)}
          );

          if (!response.ok) {
            return json({
              error:'Market data unavailable',
              upstream_status:response.status,
              server_time:Date.now(),
              result:null
            },503);
          }

          const payload = await response.json();

          data = {
            symbol:'BTC-USD',
            closeTime:Date.parse(payload.time),
            lastPrice:payload.price,
            volume:payload.volume
          };

        } catch (e) {
          return json({
            error:'Market connection failed',
            upstream_error:e.name,
            server_time:Date.now(),
            result:null
          },503);
        }

        if (
          data.symbol !== 'BTC-USD' ||
          !Number.isFinite(Number(data.closeTime)) ||
          Math.abs(Date.now()-Number(data.closeTime))>60000 ||
          !/^\d+(\.\d+)?$/.test(String(data.lastPrice)) ||
          !/^\d+(\.\d+)?$/.test(String(data.volume))
        ) {
          return json({
            error:'Invalid or stale market data',
            server_time:Date.now(),
            result:null
          },503);
        }

        const s=Number(data.volume).toFixed(2);
        const v=Number(data.lastPrice).toFixed(2);

        if (!/^\d+\.\d{2}$/.test(s)||!/^\d+\.\d{2}$/.test(v)) {
          return json({
            error:'Invalid market data',
            server_time:Date.now(),
            result:null
          },503);
        }

        const result={
          result_number:s.slice(-1)+v.split('.')[0].slice(-1),
          set_value:s,
          market_value:v,
          source:'crypto',
          captured_at:new Date(Number(data.closeTime)).toISOString()
        };

        await env.DB.prepare('UPDATE live_control SET snapshot=? WHERE id=1 AND enabled=1').bind(JSON.stringify(result)).run();

        return json({
          result,
          mode:'live',
          source:'crypto',
          server_time:Date.now()
        });
      }

      // AUTO API STATUS
      if (path === "/api/admin/auto" &&
          method === "GET") {

        if (!await isAdmin(request, env)) {
          return json({
            error: "Unauthorized"
          }, 401);
        }

        return json({
          enabled: true,
          status: "Crypto feed configured"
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
