import { publicErrorSchema } from "@store/contracts/http-errors";

export const Unauthenticated = publicErrorSchema("Unauthenticated", 401);
export type Unauthenticated = typeof Unauthenticated.Type;

export const publicError = (code: string, message: string) => ({ error: { code, message } });

export const unauthenticated = (code: string, message: string) =>
  Unauthenticated.make(publicError(code, message));
