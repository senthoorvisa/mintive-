import variant from "@jitl/quickjs-singlefile-browser-release-sync";
import { newQuickJSWASMModuleFromVariant } from "quickjs-emscripten-core";
import type { Json } from "./signed-record";
export type Invocation = {
  source: string;
  context: Json;
  domains: string[];
  scenario: string;
  timeout: number;
};
export async function evaluateGuest(input: Invocation) {
  const engine = await newQuickJSWASMModuleFromVariant(variant),
    runtime = engine.newRuntime();
  runtime.setMemoryLimit(64 * 1024 * 1024);
  runtime.setMaxStackSize(512 * 1024);
  const end = performance.now() + input.timeout;
  runtime.setInterruptHandler(() => performance.now() >= end);
  const vm = runtime.newContext();
  try {
    const fetchFixture = vm.newFunction("fetch", (handle) => {
      if (vm.typeof(handle) !== "string")
        throw Error("Expected a fixture URL.");
      const url = new URL(vm.getString(handle));
      if (
        url.protocol !== "https:" ||
        url.username ||
        url.password ||
        url.port ||
        !input.domains.includes(url.hostname) ||
        !url.hostname.endsWith(".example.test")
      )
        throw Error("Fixture egress denied.");
      if (["timeout", "error"].includes(input.scenario))
        throw Error("Fixture unavailable.");
      return vm.newString(input.scenario);
    });
    vm.setProp(vm.global, "fetch", fetchFixture);
    fetchFixture.dispose();
    const value = vm.evalCode(
      "JSON.stringify((function(context){'use strict';\n" +
        input.source +
        "\n})(" +
        JSON.stringify(input.context) +
        "))",
      "policy.js",
      { type: "global" },
    );
    if (value.error) {
      value.error.dispose();
      throw Error("Middleware evaluation failed.");
    }
    try {
      const text = vm.getString(value.value);
      if (text.length > 65536) throw Error("Result too large.");
      return JSON.parse(text) as Record<string, Json>;
    } finally {
      value.value.dispose();
    }
  } finally {
    vm.dispose();
    runtime.dispose();
  }
}
