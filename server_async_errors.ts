import type { Express, NextFunction, Request, RequestHandler, Response } from "express";

const ASYNC_WRAPPED = Symbol("vrplAsyncWrapped");
const APP_PATCHED = Symbol("vrplAsyncErrorsPatched");
const ROUTE_PATCHED = Symbol("vrplRouteAsyncPatched");

const HTTP_METHODS = [
  "get",
  "post",
  "put",
  "patch",
  "delete",
  "options",
  "head",
  "all",
  "use",
] as const;

export function normalizeAsyncError(err: unknown): Error {
  if (err instanceof Error) return err;
  if (err && typeof err === "object") {
    const anyErr = err as Record<string, any>;
    const message =
      typeof anyErr.message === "string" && anyErr.message.trim()
        ? anyErr.message
        : String(err);
    const wrapped = new Error(message);
    for (const k of ["status", "statusCode", "code", "name"]) {
      if (anyErr[k] !== undefined) (wrapped as any)[k] = anyErr[k];
    }
    return wrapped;
  }
  return new Error(err === undefined || err === null ? "Unhandled async route error" : String(err));
}

export function resolveHttpErrorStatus(err: unknown): number {
  const anyErr = err as Record<string, any> | null | undefined;
  const raw = Number(anyErr?.statusCode ?? anyErr?.status);
  if (Number.isInteger(raw) && raw >= 400 && raw <= 599) return raw;
  return 500;
}

export function wrapAsyncHandler<T extends Function>(fn: T): T {
  // Never wrap 4-argument Express error middleware: (err, req, res, next)
  if (typeof fn !== "function" || fn.length >= 4) return fn;
  if ((fn as any)[ASYNC_WRAPPED]) return fn;

  const wrapped: RequestHandler = function (
    this: unknown,
    req: Request,
    res: Response,
    next: NextFunction
  ) {
    let result: unknown;
    try {
      result = (fn as Function).call(this, req, res, next);
    } catch (syncErr) {
      if (res && res.headersSent) {
        console.error("[async-errors] synchronous error after headers sent:", req?.method, req?.originalUrl || req?.path, syncErr);
        return;
      }
      return next(normalizeAsyncError(syncErr));
    }
    if (result && typeof (result as PromiseLike<unknown>).then === "function") {
      (result as PromiseLike<unknown>).then(undefined, (asyncErr: unknown) => {
        if (res && res.headersSent) {
          console.error("[async-errors] rejected promise after headers sent:", req?.method, req?.originalUrl || req?.path, asyncErr);
          return;
        }
        next(normalizeAsyncError(asyncErr));
      });
    }
    return result;
  };

  Object.defineProperty(wrapped, ASYNC_WRAPPED, { value: true });
  Object.defineProperty(wrapped, "name", {
    value: fn.name ? `asyncWrap_${fn.name}` : "asyncWrap",
    configurable: true,
  });
  return wrapped as unknown as T;
}

function wrapArg(arg: unknown): unknown {
  if (typeof arg === "function") {
    return wrapAsyncHandler(arg);
  }
  if (Array.isArray(arg)) {
    return arg.map(wrapArg);
  }
  return arg;
}

function patchRouteInstance(route: any): any {
  if (!route || route[ROUTE_PATCHED]) return route;
  Object.defineProperty(route, ROUTE_PATCHED, { value: true });
  for (const method of HTTP_METHODS) {
    if (method === "use") continue;
    const orig = route[method];
    if (typeof orig !== "function") continue;
    route[method] = function (this: any, ...args: unknown[]) {
      return orig.apply(this, args.map(wrapArg));
    };
  }
  return route;
}

/**
 * Patches an Express 4 application instance so rejected Promises and async throws
 * inside route handlers (`app.get/post/...`, `app.use`, `app.route(...)`) are always
 * forwarded to Express error middleware instead of hanging requests or triggering
 * process-level unhandledRejection.
 */
export function enableExpressAsyncErrors<T extends Express>(app: T): T {
  if (!app || (app as any)[APP_PATCHED]) return app;
  Object.defineProperty(app, APP_PATCHED, { value: true });

  for (const method of HTTP_METHODS) {
    const orig = (app as any)[method];
    if (typeof orig !== "function") continue;
    (app as any)[method] = function (this: any, ...args: unknown[]) {
      // Preserve Express's `app.get('settingName')` overload.
      if (method === "get" && args.length === 1 && typeof args[0] === "string") {
        return orig.apply(this, args);
      }
      return orig.apply(this, args.map(wrapArg));
    };
  }

  const origRoute = (app as any).route;
  if (typeof origRoute === "function") {
    (app as any).route = function (this: any, ...args: unknown[]) {
      const route = origRoute.apply(this, args);
      return patchRouteInstance(route);
    };
  }

  return app;
}
