export const isString = <Value>(value: Value): value is Value & string => typeof value === "string";
