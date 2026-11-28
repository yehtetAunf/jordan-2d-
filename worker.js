export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/health") {
      try {
        await env.DB.prepare("SELECT 1").first();

        return Response.json({
          app: "JORDAN 2D",
          status: "online",
          database: "connected"
        });
      } catch (error) {
        return Response.json({
          status: "error",
          database: "disconnected"
        }, { status: 500 });
      }
    }

    if (url.pathname.startsWith("/api/")) {
      return Response.json({
        error: "Not found"
      }, { status: 404 });
    }

    return env.ASSETS.fetch(request);
  }
};
