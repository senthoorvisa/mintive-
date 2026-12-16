import { challenge } from "./bundle-oauth";
export function createDeviceFlow(now: () => number) {
  const requests = new Map<
    string,
    { challenge: string; until: number; policy: string; actor: string }
  >();
  return {
    begin(policy: string, hash: string) {
      if (!/^[A-Za-z0-9_-]{43}$/.test(hash))
        throw Error("S256 challenge required.");
      const code = crypto.randomUUID();
      requests.set(code, {
        policy,
        challenge: hash,
        until: now() + 300000,
        actor: "",
      });
      return code;
    },
    approve(
      code: string,
      actor: string,
      canUse: (actor: string, id: string) => boolean,
    ) {
      const d = requests.get(code);
      if (!d || d.until <= now() || d.actor || !canUse(actor, d.policy))
        throw Error("Device request rejected.");
      d.actor = actor;
    },
    async exchange(
      code: string,
      verifier: string,
      canUse: (actor: string, id: string) => boolean,
    ) {
      const hash = await challenge(verifier),
        d = requests.get(code);
      if (
        !d?.actor ||
        d.until <= now() ||
        d.challenge !== hash ||
        !canUse(d.actor, d.policy)
      )
        throw Error("Device grant unavailable.");
      requests.delete(code);
      return { actor: d.actor, policy: d.policy, expires: now() + 300000 };
    },
  };
}
