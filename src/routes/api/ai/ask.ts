import { createFileRoute } from "@tanstack/react-router";
import { requireAuth } from "@/lib/firebase-admin.server";
import { embedText, chatCompletion } from "@/lib/ai-gateway.server";

type TaskDTO = {
  title: string;
  description: string;
  priority: string;
  status: string;
  category: string;
  due_date: string | null;
  embedding: number[] | null;
};

function cosine(a: number[], b: number[]): number {
  const n = Math.min(a.length, b.length);
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < n; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (!na || !nb) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

export const Route = createFileRoute("/api/ai/ask")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          await requireAuth(request);
        } catch (r) {
          if (r instanceof Response) return r;
          throw r;
        }
        const { question, tasks } = (await request.json()) as {
          question?: string;
          tasks?: TaskDTO[];
        };
        if (!question || typeof question !== "string") {
          return new Response("Missing question", { status: 400 });
        }
        const list = Array.isArray(tasks) ? tasks : [];

        let retrieved: Array<TaskDTO & { similarity: number }> = [];
        try {
          const qEmb = await embedText(question);
          retrieved = list
            .filter((t) => Array.isArray(t.embedding))
            .map((t) => ({ ...t, similarity: cosine(qEmb, t.embedding as number[]) }))
            .sort((a, b) => b.similarity - a.similarity)
            .slice(0, 8);
        } catch (e) {
          console.error("retrieval failed", e);
          // Fallback: use first N tasks as context
          retrieved = list.slice(0, 8).map((t) => ({ ...t, similarity: 0 }));
        }

        const context_block = retrieved.length
          ? retrieved
              .map(
                (t, i) =>
                  `[${i + 1}] ${t.title} | priority=${t.priority} | status=${t.status} | category=${t.category}${t.due_date ? ` | due=${t.due_date}` : ""}\n${t.description || ""}`,
              )
              .join("\n\n")
          : "(no tasks found)";

        try {
          const answer = await chatCompletion([
            {
              role: "system",
              content: `You are an AI Task Assistant. Answer ONLY using the retrieved context below. If no relevant tasks exist, reply exactly: "I couldn't find any relevant task." Never invent tasks. Be concise and helpful.\n\nRetrieved tasks:\n${context_block}`,
            },
            { role: "user", content: question },
          ]);
          return Response.json({
            answer,
            retrieved: retrieved.map((r) => ({ title: r.title, similarity: r.similarity })),
          });
        } catch (e) {
          console.error(e);
          return new Response(
            "AI failed: " + (e instanceof Error ? e.message : "unknown"),
            { status: 500 },
          );
        }
      },
    },
  },
});
