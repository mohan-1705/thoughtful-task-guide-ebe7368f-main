import { createFileRoute } from "@tanstack/react-router";
import { requireAuth } from "@/lib/firebase-admin.server";
import { embedText } from "@/lib/ai-gateway.server";

export const Route = createFileRoute("/api/embed")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          await requireAuth(request);
        } catch (r) {
          if (r instanceof Response) return r;
          throw r;
        }
        const { text } = (await request.json()) as { text?: string };
        if (!text || typeof text !== "string") {
          return new Response("Missing text", { status: 400 });
        }
        try {
          const embedding = await embedText(text);
          return Response.json({ embedding });
        } catch (e) {
          console.error(e);
          return new Response(
            "Embedding failed: " + (e instanceof Error ? e.message : "unknown"),
            { status: 500 },
          );
        }
      },
    },
  },
});
