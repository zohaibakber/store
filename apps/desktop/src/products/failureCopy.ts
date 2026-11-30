import { failureSurface, type InventoryFailure } from "@/inventory/errors";

export const failureCopy = (failure: InventoryFailure): string => failureSurface(failure).message;
