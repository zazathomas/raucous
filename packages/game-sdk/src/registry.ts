import type { GameManifest } from "@raucous/shared";
import type { AnyServerGameModule } from "./types";

export class ServerGameRegistry {
  private readonly modules = new Map<string, AnyServerGameModule>();

  register(mod: AnyServerGameModule): this {
    const gameId = mod.manifest.id;
    if (this.modules.has(gameId)) {
      throw new Error(`Server game module already registered for gameId "${gameId}"`);
    }
    this.modules.set(gameId, mod);
    return this;
  }

  get(gameId: string): AnyServerGameModule | undefined {
    return this.modules.get(gameId);
  }

  has(gameId: string): boolean {
    return this.modules.has(gameId);
  }

  list(): AnyServerGameModule[] {
    return [...this.modules.values()];
  }

  listManifests(): GameManifest[] {
    return this.list().map((mod) => mod.manifest);
  }
}
