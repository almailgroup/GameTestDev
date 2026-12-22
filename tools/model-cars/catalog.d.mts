// Types for catalog.mjs (the tests use it).
export interface Licence { slug: string; name: string; url: string | null; ok: boolean; nc: boolean; sa: boolean }
export declare function licenceOf(meta: { license?: { slug?: string; label?: string; fullName?: string; url?: string } | null }): Licence;
export declare function readCatalog(file: string): { about: string; models: Record<string, unknown>[] };
export declare function writeCatalog(file: string, cat: { about?: string; models: Record<string, unknown>[] }, files?: string): void;
export declare function versionOf(path: string): string;
export declare function writeCredits(dir: string, cat: { models: Record<string, unknown>[] }): void;
/** the lines of a model's description that credit others */
export declare function thanksIn(description: string | null | undefined): string[];
