/** Resolves a path in `public/` against the base URL, so a build also works below a sub-path. */
export const asset = (path: string) => `${import.meta.env.BASE_URL}${path.replace(/^\//, "")}`;
