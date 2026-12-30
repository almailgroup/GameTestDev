import type { Text } from "./text";

/**
 * What the services need of the game: everything they know of the world and do in it goes through
 * here. The game fills it in (`live/LiveWorld.ts`); the tests have one made up (`tests/services/fake.ts`).
 */
export interface Spot { x: number; z: number }

/** The player, as the services see them (the same object each time: read it, don't keep it). */
export interface You extends Spot {
  /** which way they face, radians (0 is +z) */
  yaw: number;
  indoors: boolean;
  /** swimming, or out on a boat */
  afloat: boolean;
  /** knocked down, falling, or being put back on their feet */
  down: boolean;
  /** at the wheel of something, and how fast that's going, m/s */
  driving: boolean;
  speed: number;
  /** the car of their own they're driving, if it's one (its id in the garage) */
  ownCar: string | null;
}

export type Role = "taxi" | "rider" | "winch" | "valet" | "medic" | "patrol";

/** a model of the traffic's and which of its paints; "": whatever suits the role ("limo": a big dark saloon) */
export interface CarLook { model: string; variant: number }

/** A vehicle that's really there, on its errand. */
export interface LiveCar extends Spot {
  yaw: number;
  speed: number;
  /** pulled up where it was sent */
  there: boolean;
  /** no longer in the world (its street went, it was crashed into): it says no more */
  gone: boolean;
  /** metres to go by the streets, as far as it knows */
  left(): number;
  /** there's no way there by the streets that are loaded */
  lost(): boolean;
  send(aim: { x: number; z: number; via?: readonly number[]; stop: boolean }): void;
  /** It's done: it drives off as one of the traffic. */
  dismiss(): void;
  /** Take it out of the world at once (something else takes its place there). */
  remove(): void;
}

/** What's wrong with a car, as the winch sees it. */
export interface CarState extends Spot {
  /** which car it is, while it's in the world */
  key: string;
  /** on its roof or side */
  over: boolean;
  /** in the water */
  sunk: boolean;
  /** its wheels going round in soft sand and it going nowhere */
  bogged: boolean;
  wrecked: boolean;
  /** the player's at the wheel */
  driven: boolean;
  upright: boolean;
  yaw: number;
  speed: number;
}

/** A car of the player's that's in the world now. */
export interface OwnCar extends CarState { id: string }

export interface ServicesWorld {
  you(): You;
  /** the sky's hour (0 … 24), whether its clock is going, and setting it */
  hour(): number;
  clockRuns(): boolean;
  setHour(h: number): void;

  /** Put a hired vehicle on the streets near `near`, out of sight, with somewhere to go. Null: not now (ask again), or no street. */
  hire(role: Role, look: CarLook, near: Spot, within: number, aim: { x: number; z: number; stop: boolean }): LiveCar | null;
  /** Are the streets round this place loaded (so that a vehicle there could be real)? */
  loaded(at: Spot): boolean;
  /** The nearest street a car can stand in, how far off it is, and which way it runs; null: none loaded there. */
  street(at: Spot, within: number): (Spot & { yaw: number; off: number }) | null;

  /** A person with something to hand over (a rider with a bag), from beside their vehicle or, with none, from round the corner. */
  handOver(from: Spot | null, what: Text, done: (taken: boolean) => void): { cancel(): void };

  /** Put the player in the back of a hired car, and take them out at the kerb. */
  board(car: LiveCar): boolean;
  alight(): void;
  readonly aboard: boolean;
  /** A dark screen, `then` while it's dark; the player's put down there. */
  fadeTo(at: Spot, name: Text, then: () => void): void;

  // ---- the player's own cars ----
  /** Every one of the player's cars that's in the world now. */
  ownCars(): readonly OwnCar[];
  /** The car the player's in, or was last in, whether or not it's theirs (the winch comes for any). */
  lastCar(): CarState | null;
  /** ... and any of them by its key (null: it's gone) */
  car(key: string): CarState | null;
  /** Set a car of theirs down (it's made if it isn't in the world). False: no room there. */
  putCar(id: string, look: CarLook, plate: { code: number; serial: number }, at: Spot & { yaw: number }): boolean;
  /** Take it out of the world (sold; or left out of sight). */
  takeCar(id: string): void;
  /**
   * Fetch a car with the recovery truck (`truck`, or none: nobody's there to see): it goes up to it
   * over whatever ground there is, hooks it on, brings it to `to` and sets it on its wheels, facing
   * `yaw`; then `done`. False: it can't now (somebody's in it; no such car).
   */
  liftCar(key: string, truck: LiveCar | null, to: Spot & { yaw: number }, done: () => void): boolean;

  /** Set the mark on the map (null: none). */
  mark(to: (Spot & { name: Text }) | null): void;
  marked(): (Spot & { name: string }) | null;

  /** the weather now, and setting it (the forecast's plan) */
  weather(): string;
  /** the weather's the whole session's (playing online): it's left as it is */
  weatherShared?(): boolean;
  setWeather(name: string): void;

  /** What food does: how much quicker sprinting and swimming are (1: ordinary). */
  setEnergy(k: number): void;

  /** Things set down in the desert, or at an event, seen when the player's near. */
  props: {
    /** False: no level, free ground there. */
    canSetUp(at: Spot, r: number): boolean;
    show(key: string, what: string, at: Spot & { yaw: number }): void;
    hide(key: string): void;
  };
  /** A small crowd, lights and music about a place (an event, a gathering), or none. */
  gather(key: string, at: Spot | null, o?: { people: number; kind: string }): void;

  /** Something to do at a place, shown with the game's own prompt while the player's within `r` metres of it (null: no more). */
  prompt(key: string, o: { text: Text; at: () => Spot; r: number; act: () => void } | null): void;
  /** the next speed camera ahead of the car the player's driving, if there's one within 600 m */
  cameraAhead(): { limit: number; metres: number; key: string } | null;

  /** Play a piece (a file of public/assets/audio, without its ending) from `at` seconds in, out of the phone or the car's speakers; or nothing. */
  music(o: { file: string; at: number; volume: number; through: "hand" | "car" } | null): void;

  /** a sound by its own name, near the player */
  sound(name: "notice" | "ring" | "paid" | "message"): void;
  /** Is this place off the streets (open desert)? */
  desert(at: Spot): boolean;
}
