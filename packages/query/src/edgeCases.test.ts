import type { QueryClient, QueryKey } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { invalidateTags } from "./invalidateTags";
import { getTagRegistry, setTagRegistry, type TagRegistry } from "./tagRegistry";
import { useActionMutation } from "./useActionMutation";
import { useActionQuery } from "./useActionQuery";

const invalidateQueriesMock = vi.fn(async (_filters: { queryKey: QueryKey }) => {});
const useQueryMock = vi.fn(
  (options: { queryKey: QueryKey; queryFn: () => Promise<unknown> }) => options,
);

vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({
    invalidateQueries: invalidateQueriesMock,
  }),
  useQuery: (options: { queryKey: QueryKey; queryFn: () => Promise<unknown> }) =>
    useQueryMock(options),
  useMutation: (options: {
    mutationFn: (input: unknown) => Promise<unknown>;
    onSuccess?: (
      data: unknown,
      variables: unknown,
      onMutateResult: unknown,
      context: unknown,
    ) => Promise<void> | void;
  }) => ({
    mutateAsync: async (input: unknown) => {
      const data = await options.mutationFn(input);
      if (options.onSuccess) {
        await options.onSuccess(data, input, undefined, undefined);
      }
      return data;
    },
  }),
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

function getNodeEnv(): string | undefined {
  return (globalThis as { process?: { env?: { NODE_ENV?: string } } }).process?.env?.NODE_ENV;
}

function setNodeEnv(value: string | undefined): void {
  const proc = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process;
  if (proc?.env) {
    if (value === undefined) {
      delete proc.env.NODE_ENV;
    } else {
      proc.env.NODE_ENV = value;
    }
  }
}

describe("query edge cases", () => {
  const originalNodeEnv = getNodeEnv();

  beforeEach(() => {
    invalidateQueriesMock.mockReset();
    invalidateQueriesMock.mockImplementation(async () => {});
    useQueryMock.mockClear();
    setTagRegistry({});
  });

  afterEach(() => {
    setNodeEnv(originalNodeEnv);
  });

  describe("3. concurrent revalidation against the tag registry", () => {
    it("deduplicates overlapping query keys within a call and supports function resolvers", async () => {
      const resolverSpy = vi.fn(() => [["users"], ["users", "active"]] as const);

      setTagRegistry({
        users: [["users"], ["users", "list"]],
        activeUsers: resolverSpy,
      });

      const queryClient = {
        invalidateQueries: invalidateQueriesMock,
      } as unknown as QueryClient;

      await invalidateTags(queryClient, ["users", "activeUsers", "unknown-tag"]);

      expect(resolverSpy).toHaveBeenCalledOnce();
      // ["users"] appears in both "users" and "activeUsers" — must be invalidated only once
      expect(invalidateQueriesMock).toHaveBeenCalledTimes(3);
      expect(invalidateQueriesMock).toHaveBeenNthCalledWith(1, { queryKey: ["users"] });
      expect(invalidateQueriesMock).toHaveBeenNthCalledWith(2, { queryKey: ["users", "list"] });
      expect(invalidateQueriesMock).toHaveBeenNthCalledWith(3, { queryKey: ["users", "active"] });
    });

    it("handles concurrent invalidateTags calls with staggered async completions", async () => {
      const firstGate = createDeferred<void>();
      const secondGate = createDeferred<void>();

      setTagRegistry({
        users: [["users"]],
        posts: [["posts"]],
        feed: () => [["posts"], ["feed"]],
      });

      const observedKeys: QueryKey[] = [];
      let callCount = 0;

      const queryClient = {
        invalidateQueries: vi.fn(async ({ queryKey }: { queryKey: QueryKey }) => {
          callCount += 1;
          observedKeys.push(queryKey);
          if (callCount === 1) {
            await firstGate.promise;
          } else if (callCount === 2) {
            await secondGate.promise;
          }
        }),
      } as unknown as QueryClient;

      const p1 = invalidateTags(queryClient, ["users", "posts"]);
      const p2 = invalidateTags(queryClient, ["feed", "users"]);

      // Release in reverse order
      secondGate.resolve();
      firstGate.resolve();

      await Promise.all([p1, p2]);

      expect(observedKeys).toEqual(
        expect.arrayContaining([["users"], ["posts"], ["feed"]]),
      );
      expect(observedKeys).toHaveLength(5);
    });

    it("handles registry updates while concurrent invalidations are in flight", async () => {
      const gate = createDeferred<void>();

      setTagRegistry({
        a: [["a-v1"]],
        b: [["b-v1"]],
      });

      const invalidated: QueryKey[] = [];
      let blocked = false;

      const queryClient = {
        invalidateQueries: vi.fn(async ({ queryKey }: { queryKey: QueryKey }) => {
          invalidated.push(queryKey);
          if (!blocked) {
            blocked = true;
            await gate.promise;
          }
        }),
      } as unknown as QueryClient;

      const inFlight = invalidateTags(queryClient, ["a", "b"]);

      // Swap registry while inFlight is paused awaiting "a"
      setTagRegistry({
        a: [["a-v2"]],
        b: [["b-v2"]],
      });

      const concurrent = invalidateTags(queryClient, ["a"]);
      gate.resolve();

      await Promise.all([inFlight, concurrent]);

      expect(invalidated).toEqual(
        expect.arrayContaining([["a-v1"], ["b-v2"], ["a-v2"]]),
      );
    });

    it("no-ops when tags are undefined, empty, or not registered", async () => {
      const queryClient = {
        invalidateQueries: invalidateQueriesMock,
      } as unknown as QueryClient;

      await invalidateTags(queryClient);
      await invalidateTags(queryClient, []);
      await invalidateTags(queryClient, ["nonexistent"]);

      expect(invalidateQueriesMock).not.toHaveBeenCalled();
    });

    it("propagates rejection if queryClient.invalidateQueries fails", async () => {
      setTagRegistry({ users: [["users"]] });

      const queryClient = {
        invalidateQueries: vi.fn(async () => {
          throw new Error("QueryClient disposed");
        }),
      } as unknown as QueryClient;

      await expect(invalidateTags(queryClient, ["users"])).rejects.toThrow(
        "QueryClient disposed",
      );
    });
  });

  describe("tagRegistry validation and malformed entries", () => {
    it("throws in non-production for empty tag keys and non-array/non-function resolvers", () => {
      expect(() =>
        setTagRegistry({
          "": [["users"]],
        }),
      ).toThrow("Tag registry keys must be non-empty strings.");

      expect(() =>
        setTagRegistry({
          users: "not-an-array" as unknown as readonly QueryKey[],
        }),
      ).toThrow('Tag "users" must map to an array of query keys or a resolver function.');
    });

    it("accepts function resolvers and skips validation in production", () => {
      const fnResolver = () => [["items"]] as const;
      setTagRegistry({ items: fnResolver });
      expect(getTagRegistry().items).toBe(fnResolver);

      setNodeEnv("production");
      const malformedRegistry = {
        "": "ignored-in-prod",
      } as unknown as TagRegistry;

      expect(() => setTagRegistry(malformedRegistry)).not.toThrow();
      expect(getTagRegistry()).toBe(malformedRegistry);
    });
  });

  describe("useActionMutation and useActionQuery edge cases", () => {
    it("runs concurrent mutations with overlapping tag invalidations and invokes onSuccess", async () => {
      setTagRegistry({
        todos: [["todos"]],
        stats: [["stats"]],
      });

      const onSuccess = vi.fn(async () => {});
      const action = Object.assign(
        async (input: { id: string }) => ({ id: input.id, done: true }),
        { tags: ["todos"] as const },
      );

      const mutation = useActionMutation(action, {
        invalidateWithTags: ["todos", "stats"],
        onSuccess,
      });

      const [r1, r2] = await Promise.all([
        mutation.mutateAsync({ id: "1" }),
        mutation.mutateAsync({ id: "2" }),
      ]);

      expect(r1).toEqual({ id: "1", done: true });
      expect(r2).toEqual({ id: "2", done: true });
      expect(onSuccess).toHaveBeenCalledTimes(2);
      expect(invalidateQueriesMock).toHaveBeenCalledTimes(4);
    });

    it("skips tag invalidation when invalidateOnSuccess is false while still calling onSuccess", async () => {
      setTagRegistry({ todos: [["todos"]] });

      const onSuccess = vi.fn();
      const action = Object.assign(async (input: { id: string }) => ({ id: input.id }), {
        tags: ["todos"] as const,
      });

      const mutation = useActionMutation(action, {
        invalidateOnSuccess: false,
        onSuccess,
      });

      await mutation.mutateAsync({ id: "1" });

      expect(invalidateQueriesMock).not.toHaveBeenCalled();
      expect(onSuccess).toHaveBeenCalledOnce();
    });

    it("executes queryFn inside useActionQuery and forwards input and async errors", async () => {
      const okAction = vi.fn(async (input: { page: number }) => ({ items: [input.page] }));

      useActionQuery(okAction, {
        input: { page: 2 },
        queryKey: ["items", 2],
        readPolicy: "read-only",
      });

      const passedOptions = useQueryMock.mock.calls[0]?.[0];
      expect(passedOptions).toBeDefined();
      await expect(passedOptions!.queryFn()).resolves.toEqual({ items: [2] });
      expect(okAction).toHaveBeenCalledWith({ page: 2 });

      const failingAction = vi.fn(async (_input: { page: number }) => {
        throw new Error("Fetch failed");
      });

      useActionQuery(failingAction, {
        input: { page: 3 },
        queryKey: ["items", 3],
        readPolicy: "read-only",
      });

      const failingOptions = useQueryMock.mock.calls[1]?.[0];
      await expect(failingOptions!.queryFn()).rejects.toThrow("Fetch failed");
    });
  });
});
