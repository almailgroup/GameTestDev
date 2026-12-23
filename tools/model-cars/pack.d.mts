import type { Document } from "@gltf-transform/core";
export declare const KIND: Record<string, number>;
export declare const SHINE: number;
export declare function packNear(doc: Document, o?: { most?: number; side?: number; room?: number; dots?: number; bumps?: boolean; lacquer?: boolean; tiles?: boolean | number; fine?: boolean; car?: object | null }): Promise<{ counts: Record<string, number>; atlas: [number, number] | null; scale: number; tiled: number }>;
