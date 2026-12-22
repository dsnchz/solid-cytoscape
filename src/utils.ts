/**
 * The `error` arm of effects that read props: a rejected async prop goes to the nearest
 * `<Errored>` instead of being logged and skipped.
 */
export const throwToBoundary = (error: unknown): never => {
  throw error;
};
