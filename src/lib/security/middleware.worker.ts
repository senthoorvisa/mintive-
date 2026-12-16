import { evaluateGuest, type Invocation } from "./middleware-vm";
self.onmessage = async (e: MessageEvent<Invocation>) => {
  try {
    self.postMessage({ ok: true, result: await evaluateGuest(e.data) });
  } catch {
    self.postMessage({ ok: false });
  }
};
