import type { Invocation } from "./middleware-vm";
import type { Json } from "./signed-record";
export async function runMiddleware(
  input: Invocation,
): Promise<Record<string, Json>> {
  if (JSON.stringify(input).length > 262144)
    throw Error("Fixture exceeds input budget.");
  if (typeof Worker === "undefined") {
    const { evaluateGuest } = await import("./middleware-vm");
    return evaluateGuest(input);
  }
  const worker = new Worker(
    new URL("./middleware.worker.ts", import.meta.url),
    { type: "module" },
  );
  try {
    return await new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(Error("Middleware timed out.")),
        input.timeout,
      );
      worker.onmessage = (e) => {
        clearTimeout(timer);
        if (e.data.ok) resolve(e.data.result);
        else reject(Error("Middleware failed."));
      };
      worker.onerror = () => {
        clearTimeout(timer);
        reject(Error("Middleware unavailable."));
      };
      worker.postMessage(input);
    });
  } finally {
    worker.terminate();
  }
}
