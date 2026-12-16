export type Provider =
  "OpenAI" | "Anthropic" | "Fireworks" | "Amazon Bedrock" | "OpenAI-compatible";
type Meter = {
  input_tokens: number;
  output_tokens: number;
  cached_tokens: number;
  reasoning_tokens: number;
};
// Construct provider-native fixture payloads inside the local transport boundary.
export function providerFixture(
  provider: Provider,
  model: string,
  prompt: string,
  embedding: boolean,
) {
  const content = [{ type: "text", text: prompt }],
    messages = [{ role: "user", content }];
  if (provider === "Anthropic")
    return {
      operation: "messages",
      payload: { model, messages, max_tokens: 8 },
    };
  if (provider === "Amazon Bedrock")
    return {
      operation: "Converse",
      payload: {
        modelId: model,
        messages: [{ role: "user", content: [{ text: prompt }] }],
        inferenceConfig: { maxTokens: 8 },
      },
    };
  return {
    operation: embedding ? "embeddings" : "chat.completions",
    payload: embedding
      ? { model, input: prompt }
      : { model, messages: [{ role: "user", content: prompt }] },
  };
}
export function streamPreview(
  path: string,
  text: string,
  model: string,
  usage: Meter,
  signal?: AbortSignal,
) {
  const parts = text.split(/(?<= )/),
    event = (name: string, data: unknown) =>
      "event: " + name + "\ndata: " + JSON.stringify(data) + "\n\n";
  const frames =
    path === "/v1/messages"
      ? [
          event("message_start", {
            type: "message_start",
            message: { role: "assistant", model },
          }),
          ...parts.map((s) =>
            event("content_block_delta", {
              type: "content_block_delta",
              index: 0,
              delta: { type: "text_delta", text: s },
            }),
          ),
          event("message_delta", { usage }),
          event("message_stop", { type: "message_stop" }),
        ]
      : path === "/v1/responses"
        ? [
            ...parts.map((delta) =>
              event("response.output_text.delta", { delta }),
            ),
            event("response.completed", { usage }),
          ]
        : [
            ...parts.map(
              (content) =>
                "data: " +
                JSON.stringify({
                  object: "chat.completion.chunk",
                  model,
                  choices: [{ delta: { content } }],
                }) +
                "\n\n",
            ),
            "data: " + JSON.stringify({ choices: [], usage }) + "\n\n",
            "data: [DONE]\n\n",
          ];
  return {
    contentType: "text/event-stream",
    frames,
    async *read() {
      for (const frame of frames) {
        signal?.throwIfAborted();
        yield frame;
        await Promise.resolve();
      }
    },
  };
}
