import { RE2JS } from "re2js";
import type { Json } from "./signed-record";
import type { Sample } from "@/lib/repositories/screening-demo";
const email = RE2JS.compile("[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}"),
  phone = RE2JS.compile("\\b[0-9]{3}[- ][0-9]{3}[- ][0-9]{4}\\b"),
  ssn = RE2JS.compile("\\b[0-9]{3}-[0-9]{2}-[0-9]{4}\\b");
function luhn(value: string) {
  let sum = 0,
    twice = false;
  for (const digit of [...value].reverse()) {
    let n = Number(digit);
    if (twice) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    twice = !twice;
  }
  return sum % 10 === 0;
}
function entropy(s: string) {
  const counts = new Map<string, number>();
  for (const c of s) counts.set(c, (counts.get(c) ?? 0) + 1);
  return [...counts.values()].reduce(
    (n, v) => n - (v / s.length) * Math.log2(v / s.length),
    0,
  );
}
// Educational patterns return labels only. Content never enters a finding.
export function detectSamples(value: Json): Sample[] {
  const text = JSON.stringify(value).slice(0, 65536),
    labels: Sample[] = [];
  if (email.test(text)) labels.push("email");
  if (phone.test(text)) labels.push("phone");
  if (ssn.test(text)) labels.push("ssn");
  if ((text.match(/\b\d{13,19}\b/g) ?? []).some(luhn)) labels.push("card");
  if (
    (text.match(/\bdemo_secret_[A-Za-z0-9_-]{20,96}/g) ?? []).some(
      (token) => entropy(token.slice(12)) > 3,
    )
  )
    labels.push("secret");
  if (text.includes("[sample:prompt_injection]")) labels.push("injection");
  if (text.includes("[sample:harmful_content]")) labels.push("harmful");
  return labels;
}
