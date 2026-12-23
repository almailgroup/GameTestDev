import { toLatLon } from "../../world/real/geo";
import type { RealWorld } from "../../world/real/RealWorld";
import type { RealLife } from "../../world/real/life/RealLife";
import type { RealSites } from "../../world/real/RealSites";
import type { RealInfra } from "../../world/real/infra/RealInfra";
import type { RealInteriors } from "../../world/real/interiors/RealInteriors";
import type { RealFlora } from "../../world/real/flora/RealFlora";
import type { NightLights } from "../../world/env/NightLights";
import type { SkyLights } from "../../world/env/SkyLights";
import type { Traffic } from "../../world/traffic/Traffic";
import type { ParkedCars } from "../../world/traffic/ParkedCars";
import type { CityLife } from "../crowd/CityLife";

/** what the real world's running, and what of it the loop has timed (read as the line's written) */
export interface RealParts {
  fixture: boolean;
  at: () => { x: number; z: number };
  info: () => { triangles: number; calls: number };
  rw: RealWorld;
  traffic: Traffic;
  life: CityLife;
  realLife: RealLife;
  people: () => number;
  parked: ParkedCars;
  lamps: NightLights;
  realSites: RealSites;
  infra: RealInfra | null;
  rooms: RealInteriors | null;
  flora: RealFlora | null;
  skyLights: SkyLights;
  ms: { traffic: number; people: number; crowd: number; tiles: number; max: number };
  loop: () => { waiting: number; sites: number; sitesMax: number };
}

/** The real world's numbers, as the developers' readout shows them in the corner. */
export function realStats(o: RealParts): string {
  const { rw, traffic, life, realLife, parked, lamps, realSites, infra, rooms, flora, skyLights, ms: lifeMs } = o, { waiting, sites: sitesMs, sitesMax } = o.loop();
  const st = rw.stats, info = o.info(), p = o.at(), [lat, lon] = toLatLon(p.x, p.z), ls = realLife.stats;
  return `Real Kuwait${o.fixture ? " (made-up tiles)" : ""} · ${lat.toFixed(4)}, ${lon.toFixed(4)}${waiting > 0.2 ? " · waiting for the ground" : ""}\n` +
    `tiles ${st.near} near, ${st.far} far · ${st.pending} building · ${st.fetching} loading · ground ${Math.round(st.triangles / 1000)}k tris · frame ${Math.round(info.triangles / 1000)}k tris, ${info.calls} draws\n` +
    `worker ${st.workerMs.toFixed(0)} ms/tile (max ${st.workerMaxMs.toFixed(0)}) · streets ${st.streetsMs.toFixed(1)} ms (max ${st.streetsMaxMs.toFixed(1)}) · world ${st.frameMs.toFixed(1)} ms/frame (max ${st.frameMaxMs.toFixed(1)}) · physics ${st.patches} patches · ${st.memoryMB.toFixed(0)} MB\n` +
    `buildings ${st.blocks[0]}/${st.blocks[1]}/${st.blocks[2]} tiles at lod 0/1/2 · ${Math.round(st.blockTris / 1000)}k tris · ${st.blocksPending} drawing · worker ${st.blocksWorkerMs.toFixed(0)} ms (max ${st.blocksWorkerMaxMs.toFixed(0)}) · meshes ${st.blocksMs.toFixed(1)} ms (max ${st.blocksMaxMs.toFixed(1)}) · physics ${st.blockBodies} patches, ${st.blockBoxes} boxes (add max ${st.blockAddMaxMs.toFixed(1)} ms) · ${st.lamps} lamps\n` +
    `life: traffic ${traffic.count} cars on ${ls.roads} roads, ${ls.signals} lights · ${life.out}/${o.people()} people out, ${ls.places} places · ${parked.stats.spots} parked (${parked.stats.drawn} drawn) · ${ls.posts} street lamps, ${lamps.stats.lamps} lit · ${ls.tiles} tiles, ${ls.queued} waiting · ms traffic ${lifeMs.traffic.toFixed(1)}, people ${(lifeMs.people + lifeMs.crowd).toFixed(1)}, tiles ${lifeMs.tiles.toFixed(1)} (step max ${ls.maxMs.toFixed(1)} ${ls.maxWhat}), frame max ${lifeMs.max.toFixed(1)}\n` +
    `sites: ${realSites.stats.built} built (${realSites.stats.kept} skyline) · ${Math.round(realSites.stats.triangles / 1000)}k tris, ${realSites.stats.draws} meshes · ${realSites.stats.bodies} with physics (${realSites.stats.boxes} boxes) · build last ${realSites.stats.buildMs.toFixed(1)} ms, max ${realSites.stats.buildMaxMs.toFixed(1)} (${realSites.stats.maxWhat}) · ${sitesMs.toFixed(1)} ms/frame (max ${sitesMax.toFixed(1)}) · ${rw.stats.blocksCleared} buildings cleared · ${skyLights.stats.beacons} beacons` +
    (infra ? `\ninfra: ${infra.stats.tiles} tiles (${infra.stats.loading} coming) · ${infra.stats.drawn}/${infra.stats.instances} models drawn in ${infra.stats.draws} draws, ${Math.round(infra.stats.triangles / 1000)}k tris · fill ${infra.stats.fillMs.toFixed(1)} ms, build max ${infra.stats.buildMaxMs.toFixed(1)} ms · ${infra.stats.bodies} tiles' physics (${infra.stats.boxes} boxes) · ${infra.stats.flares} flares, ${infra.stats.beacons} aviation lights` : "") +
    (rooms ? `\nrooms: ${rooms.stats.open} buildings open, ${rooms.stats.storeys} storeys · ${Math.round(rooms.stats.triangles / 1000)}k tris · worker ${rooms.stats.workerMs.toFixed(0)} ms (max ${rooms.stats.workerMaxMs.toFixed(0)}) · step max ${rooms.stats.stepMaxMs.toFixed(1)} ms (${rooms.stats.stepMaxWhat}) · ${rooms.stats.frameMs.toFixed(1)} ms/frame${rooms.inside ? ` · in a ${rooms.inside.kind}'s ${rooms.inside.room.kind}` : ""}` : "") +
    (flora ? `\nflora: ${st.floraTiles} tiles planted, ${st.floraPending} planting · worker ${st.floraMs.toFixed(0)} ms (max ${st.floraMaxMs.toFixed(0)}) · ${flora.stats.near}+${flora.stats.mid} models, ${flora.stats.impostors} impostors · ${Math.round(flora.stats.triangles / 1000)}k tris · ${flora.stats.instances} held · ${flora.stats.fairy} fairy lights` : "");
}
