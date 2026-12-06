import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import {
  __resetActionContextForTests,
  resolveActionContext,
  setActionContext,
} from "./context";
import { defineAction } from "./defineAction";
import {
  __resetLoggerForTests,
  configureLogger,
  createActionLogger,
  type ActionLogEvent,
} from "./logger";
import { createFeatureKeys, createFeatureTags, createQueryKeys } from "./queryKeys";
import { revalidateTags } from "./revalidateTags";

vi.mock("./revalidateTags", () => ({
  revalidateTags: vi.fn(async () => {}),
}));

function createDeferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function withTimeout<T>(work: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${ms}ms`));
    }, ms);

    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

describe("core edge cases", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    __resetActionContextForTests();
    __resetLoggerForTests();
    setActionContext(async () => ({ requestId: "req-default" }));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  describe("1. timeouts in beforeAction / afterAction", () => {
    it("aborts execution and skips handler, afterAction, and revalidation when beforeAction times out", async () => {
      vi.useFakeTimers();

      const events: ActionLogEvent[] = [];
      configureLogger({ enabled: true, onLog: (e) => events.push(e) });

      const handler = vi.fn(async () => ({ ok: true }));
      const afterAction = vi.fn();

      const action = defineAction({
        name: "timeoutBefore",
        input: z.object({ id: z.string() }),
        tags: ["items"],
        beforeAction: async () => {
          const neverResolves = new Promise<void>(() => {});
          await withTimeout(neverResolves, 100, "beforeAction");
        },
        afterAction,
        handler,
      });

      const promise = action({ id: "1" });
      const assertion = expect(promise).rejects.toThrow("beforeAction timed out after 100ms");

      await vi.advanceTimersByTimeAsync(100);
      await assertion;

      expect(handler).not.toHaveBeenCalled();
      expect(afterAction).not.toHaveBeenCalled();
      expect(revalidateTags).not.toHaveBeenCalled();

      const errorEvent = events.find((e) => e.phase === "action_error");
      expect(errorEvent).toBeDefined();
      expect(errorEvent?.actionName).toBe("timeoutBefore");
    });

    it("rejects and skips output validation and revalidation when afterAction times out", async () => {
      vi.useFakeTimers();

      const events: ActionLogEvent[] = [];
      configureLogger({ enabled: true, onLog: (e) => events.push(e) });

      const handler = vi.fn(async ({ input }: { input: { id: string } }) => ({
        id: input.id,
        saved: true,
      }));
      const outputSchema = z.object({ id: z.string(), saved: z.boolean() });
      const parseSpy = vi.spyOn(outputSchema, "parse");

      const action = defineAction({
        name: "timeoutAfter",
        input: z.object({ id: z.string() }),
        output: outputSchema,
        tags: ["items"],
        afterAction: async () => {
          const neverResolves = new Promise<void>(() => {});
          await withTimeout(neverResolves, 150, "afterAction");
        },
        handler,
      });

      const promise = action({ id: "42" });
      const assertion = expect(promise).rejects.toThrow("afterAction timed out after 150ms");

      await vi.advanceTimersByTimeAsync(150);
      await assertion;

      expect(handler).toHaveBeenCalledOnce();
      expect(parseSpy).not.toHaveBeenCalled();
      expect(revalidateTags).not.toHaveBeenCalled();

      const errorEvent = events.find((e) => e.phase === "action_error");
      expect(errorEvent).toBeDefined();
      expect(errorEvent?.actionName).toBe("timeoutAfter");
    });

    it("completes normally when slow async beforeAction and afterAction resolve before timeout", async () => {
      vi.useFakeTimers();

      const order: string[] = [];

      const action = defineAction({
        name: "slowSuccess",
        input: z.object({ value: z.number() }),
        tags: ["metrics"],
        beforeAction: async () => {
          await withTimeout(
            new Promise<void>((resolve) =>
              setTimeout(() => {
                order.push("before");
                resolve();
              }, 30),
            ),
            100,
            "beforeAction",
          );
        },
        handler: async ({ input }) => {
          order.push("handler");
          return { doubled: input.value * 2 };
        },
        afterAction: async ({ result }) => {
          return withTimeout(
            new Promise<{ doubled: number }>((resolve) =>
              setTimeout(() => {
                order.push("after");
                resolve({ doubled: result.doubled + 1 });
              }, 40),
            ),
            100,
            "afterAction",
          );
        },
      });

      const promise = action({ value: 5 });
      await vi.advanceTimersByTimeAsync(70);

      await expect(promise).resolves.toEqual({ doubled: 11 });
      expect(order).toEqual(["before", "handler", "after"]);
      expect(revalidateTags).toHaveBeenCalledWith(["metrics"]);
    });
  });

  describe("2. malformed payloads", () => {
    it("rejects null, undefined, and primitive payloads before context or middleware", async () => {
      const beforeAction = vi.fn();
      const handler = vi.fn(async () => ({ ok: true }));

      const action = defineAction({
        input: z.object({ title: z.string().min(1), count: z.number().finite() }),
        beforeAction,
        handler,
      });

      const malformedPayloads: unknown[] = [
        null,
        undefined,
        "raw-string",
        123,
        true,
        [],
        {},
        { title: "", count: 1 },
        { title: "valid", count: Number.NaN },
        { title: "valid", count: Number.POSITIVE_INFINITY },
        { title: 999, count: "not-a-number" },
      ];

      for (const payload of malformedPayloads) {
        await expect(action(payload as { title: string; count: number })).rejects.toMatchObject({
          name: "ZodError",
        });
      }

      expect(beforeAction).not.toHaveBeenCalled();
      expect(handler).not.toHaveBeenCalled();
    });

    it("rejects deeply nested malformed payloads", async () => {
      const handler = vi.fn(async () => ({ ok: true }));

      const action = defineAction({
        input: z.object({
          user: z.object({
            email: z.string().email(),
            roles: z.array(z.enum(["admin", "member"])).min(1),
          }),
        }),
        handler,
      });

      await expect(
        action({
          user: { email: "not-an-email", roles: ["superadmin" as "admin"] },
        }),
      ).rejects.toMatchObject({ name: "ZodError" });

      expect(handler).not.toHaveBeenCalled();
    });

    it("falls back to recursive cloning when input contains non-structuredCloneable values", async () => {
      const createdAt = new Date("2026-01-01T00:00:00.000Z");
      const helperFn = () => "original";

      const action = defineAction({
        input: z.custom<{
          meta: { label: string; createdAt: Date; tags: string[] };
          fn: () => string;
        }>((val) => typeof val === "object" && val !== null),
        beforeAction: ({ input }) => {
          // Mutate the cloned middleware input — must not leak into handler input
          input.meta.label = "mutated-in-middleware";
          input.meta.tags.push("injected");
          input.meta.createdAt.setFullYear(2099);
        },
        handler: async ({ input }) => ({
          label: input.meta.label,
          tags: input.meta.tags,
          year: input.meta.createdAt.getUTCFullYear(),
          fnResult: input.fn(),
        }),
      });

      const result = await action({
        meta: { label: "initial", createdAt, tags: ["a"] },
        fn: helperFn,
      });

      expect(result).toEqual({
        label: "initial",
        tags: ["a"],
        year: 2026,
        fnResult: "original",
      });
    });

    it("rejects malformed handler output and skips tag revalidation", async () => {
      const action = defineAction({
        input: z.object({ id: z.string() }),
        output: z.object({ id: z.string(), total: z.number().nonnegative() }),
        tags: ["orders"],
        handler: async () => null as unknown as { id: string; total: number },
      });

      await expect(action({ id: "ord-1" })).rejects.toMatchObject({ name: "ZodError" });
      expect(revalidateTags).not.toHaveBeenCalled();
    });

    it("rejects malformed query keys, feature keys, and feature tags", () => {
      const badQueryKeys = createQueryKeys({
        notArray: () => "users" as unknown as readonly unknown[],
        withBigInt: () => ["users", BigInt(1)],
        withSymbol: () => ["users", Symbol("s")],
        withNestedFn: () => ["users", { filter: { fn: () => {} } }],
      });

      expect(() => badQueryKeys.notArray()).toThrow('Query key "notArray" must return an array.');
      expect(() => badQueryKeys.withBigInt()).toThrow("must be JSON-serializable");
      expect(() => badQueryKeys.withSymbol()).toThrow("must be JSON-serializable");
      expect(() => badQueryKeys.withNestedFn()).toThrow("must be JSON-serializable");

      const badFeatureKeys = createFeatureKeys("orders", {
        notArray: () => "invalid" as unknown as readonly unknown[],
      });
      expect(() => badFeatureKeys.notArray()).toThrow(
        'Feature key "orders.notArray" must return an array.',
      );

      const badFeatureTags = createFeatureTags("orders", {
        notArray: () => ({ bad: true }) as unknown as readonly unknown[],
        withNull: () => [null, true, 42],
      });
      expect(() => badFeatureTags.notArray()).toThrow(
        'Feature tag "orders.notArray" must return an array.',
      );
      expect(badFeatureTags.withNull()).toBe("orders:null:true:42");
    });
  });

  describe("4. race conditions in setActionContext under concurrent requests", () => {
    it("isolates per-request async context across concurrent action invocations", async () => {
      const deferredA = createDeferred<{ requestId: string; user: string }>();
      const deferredB = createDeferred<{ requestId: string; user: string }>();

      let callIndex = 0;
      setActionContext(async () => {
        callIndex += 1;
        return callIndex === 1 ? deferredA.promise : deferredB.promise;
      });

      const observedBefore: string[] = [];
      const observedAfter: string[] = [];

      const action = defineAction({
        input: z.object({ payload: z.string() }),
        beforeAction: ({ ctx }: { input: { payload: string }; ctx: { requestId: string; user: string } }) => {
          observedBefore.push(`${ctx.requestId}:${ctx.user}`);
        },
        handler: async ({ input, ctx }) => ({
          payload: input.payload,
          requestId: ctx.requestId,
          user: ctx.user,
        }),
        afterAction: ({ ctx, result }) => {
          observedAfter.push(`${ctx.requestId}:${result.payload}`);
        },
      });

      // Fire request A first, then request B concurrently
      const reqA = action({ payload: "alpha" });
      const reqB = action({ payload: "beta" });

      // Resolve B before A to simulate out-of-order async completion
      deferredB.resolve({ requestId: "req-B", user: "bob" });
      deferredA.resolve({ requestId: "req-A", user: "alice" });

      const [resA, resB] = await Promise.all([reqA, reqB]);

      expect(resA).toEqual({ payload: "alpha", requestId: "req-A", user: "alice" });
      expect(resB).toEqual({ payload: "beta", requestId: "req-B", user: "bob" });
      expect(observedBefore).toContain("req-A:alice");
      expect(observedBefore).toContain("req-B:bob");
      expect(observedAfter).toContain("req-A:alpha");
      expect(observedAfter).toContain("req-B:beta");
    });

    it("preserves in-flight context resolution when setActionContext is re-registered concurrently", async () => {
      const firstDeferred = createDeferred<{ tenant: string }>();

      setActionContext(() => firstDeferred.promise);

      const action = defineAction({
        input: z.object({ id: z.string() }),
        handler: async ({ input, ctx }: { input: { id: string }; ctx: { tenant: string } }) => ({
          id: input.id,
          tenant: ctx.tenant,
        }),
      });

      // Start first request while factory #1 is active
      const firstRequest = action({ id: "1" });

      // Re-register factory #2 while request #1 is still awaiting factory #1
      setActionContext(async () => ({ tenant: "tenant-2" }));
      const secondRequest = action({ id: "2" });

      // Complete factory #1 after request #2 has already started
      firstDeferred.resolve({ tenant: "tenant-1" });

      const [firstResult, secondResult] = await Promise.all([firstRequest, secondRequest]);

      expect(firstResult).toEqual({ id: "1", tenant: "tenant-1" });
      expect(secondResult).toEqual({ id: "2", tenant: "tenant-2" });
    });

    it("isolates context factory rejection to the failing concurrent request", async () => {
      let attempt = 0;
      setActionContext(async () => {
        attempt += 1;
        if (attempt === 1) {
          throw new Error("Session expired");
        }
        return { requestId: `req-${attempt}` };
      });

      const action = defineAction({
        input: z.object({ n: z.number() }),
        handler: async ({ input, ctx }: { input: { n: number }; ctx: { requestId: string } }) => ({
          n: input.n,
          requestId: ctx.requestId,
        }),
      });

      const [r1, r2] = await Promise.allSettled([action({ n: 1 }), action({ n: 2 })]);

      expect(r1.status).toBe("rejected");
      if (r1.status === "rejected") {
        expect(r1.reason).toBeInstanceOf(Error);
        expect((r1.reason as Error).message).toBe("Session expired");
      }

      expect(r2.status).toBe("fulfilled");
      if (r2.status === "fulfilled") {
        expect(r2.value).toEqual({ n: 2, requestId: "req-2" });
      }
    });

    it("throws when setActionContext or resolveActionContext is called in a browser environment", async () => {
      vi.stubGlobal("window", {});

      expect(() => setActionContext(() => ({ ok: true }))).toThrow(
        "setActionContext must be called on the server.",
      );
      await expect(resolveActionContext()).rejects.toThrow(
        "resolveActionContext must be called on the server.",
      );
    });
  });

  describe("5. async errors in lifecycle hooks", () => {
    it("handles async non-Error rejection in beforeAction without calling handler or revalidation", async () => {
      const events: ActionLogEvent[] = [];
      configureLogger({ enabled: true, onLog: (e) => events.push(e) });

      const handler = vi.fn(async () => ({ ok: true }));
      const afterAction = vi.fn();

      const action = defineAction({
        name: "asyncBeforeReject",
        input: z.object({ id: z.string() }),
        tags: ["users"],
        beforeAction: async () => {
          await Promise.resolve();
          throw "RATE_LIMITED";
        },
        afterAction,
        handler,
      });

      await expect(action({ id: "u-1" })).rejects.toBe("RATE_LIMITED");
      expect(handler).not.toHaveBeenCalled();
      expect(afterAction).not.toHaveBeenCalled();
      expect(revalidateTags).not.toHaveBeenCalled();

      expect(events.map((e) => e.phase)).toEqual([
        "action_start",
        "context_resolved",
        "action_error",
      ]);
    });

    it("handles async error in handler and skips afterAction, output validation, and revalidation", async () => {
      const events: ActionLogEvent[] = [];
      configureLogger({ enabled: true, onLog: (e) => events.push(e) });

      const afterAction = vi.fn();
      const outputSchema = z.object({ ok: z.boolean() });
      const parseSpy = vi.spyOn(outputSchema, "parse");

      const action = defineAction({
        name: "asyncHandlerReject",
        input: z.object({ id: z.string() }),
        output: outputSchema,
        tags: ["users"],
        beforeAction: async () => {
          await Promise.resolve();
        },
        afterAction,
        handler: async () => {
          await Promise.resolve();
          throw new Error("DB connection lost");
        },
      });

      await expect(action({ id: "u-1" })).rejects.toThrow("DB connection lost");
      expect(afterAction).not.toHaveBeenCalled();
      expect(parseSpy).not.toHaveBeenCalled();
      expect(revalidateTags).not.toHaveBeenCalled();

      expect(events.map((e) => e.phase)).toEqual([
        "action_start",
        "context_resolved",
        "before_action",
        "action_error",
      ]);
    });

    it("handles async rejection in afterAction and skips output validation and revalidation", async () => {
      const events: ActionLogEvent[] = [];
      configureLogger({ enabled: true, onLog: (e) => events.push(e) });

      const outputSchema = z.object({ ok: z.boolean() });
      const parseSpy = vi.spyOn(outputSchema, "parse");

      const action = defineAction({
        name: "asyncAfterReject",
        input: z.object({ id: z.string() }),
        output: outputSchema,
        tags: ["users"],
        handler: async () => ({ ok: true }),
        afterAction: async () => {
          await Promise.resolve();
          throw new Error("Audit log sink unavailable");
        },
      });

      await expect(action({ id: "u-1" })).rejects.toThrow("Audit log sink unavailable");
      expect(parseSpy).not.toHaveBeenCalled();
      expect(revalidateTags).not.toHaveBeenCalled();

      expect(events.map((e) => e.phase)).toEqual([
        "action_start",
        "context_resolved",
        "handler_complete",
        "action_error",
      ]);
    });

    it("propagates async error from revalidateTags and logs action_error", async () => {
      const events: ActionLogEvent[] = [];
      configureLogger({ enabled: true, onLog: (e) => events.push(e) });

      vi.mocked(revalidateTags).mockRejectedValueOnce(new Error("Cache backend unreachable"));

      const action = defineAction({
        name: "revalidationReject",
        input: z.object({ id: z.string() }),
        tags: ["users"],
        handler: async () => ({ ok: true }),
      });

      await expect(action({ id: "u-1" })).rejects.toThrow("Cache backend unreachable");

      expect(events.map((e) => e.phase)).toEqual([
        "action_start",
        "context_resolved",
        "handler_complete",
        "action_error",
      ]);
    });

    it("routes warn and error logs to console.warn and console.error when onLog is omitted", () => {
      configureLogger({ enabled: true });
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

      const logger = createActionLogger("consoleRouting");
      logger.log("handler_complete", "warn");
      logger.log("action_error", "error", { reason: "boom" });

      expect(warnSpy).toHaveBeenCalledOnce();
      expect(errorSpy).toHaveBeenCalledOnce();
    });
  });
});
