/**
 * PBS Distributor
 * Converts typed entity arrays back into raw PbsSection[] and saves to the
 * correct PBS files. Inverse of pbsUnified.ts loaders.
 */
import { loadPbsFile, savePbsFile, writeRawPbsFile } from "./tauriApi";
import type { PbsSection, PbsField } from "../types/pbsTypes";
import type {
  PokemonEntry, MoveEntry, AbilityEntry, ItemEntry, TypeEntry,
  TrainerEntry, TrainerTypeEntry, EncounterEntry, MapMetaEntry, MetadataEntry,
  TrainerPokemon,
} from "../types/pbsEntityTypes";
import { serializeBaseStats, serializeMoves, serializeEvolutions } from "./pbsUnified";

// ── Field builder ─────────────────────────────────────────────────────────────

function f(key: string, value: string | number | boolean | undefined | null): PbsField | null {
  if (value === undefined || value === null || value === "") return null;
  return { key, value: String(value) };
}

function fields(...items: (PbsField | null)[]): PbsField[] {
  return items.filter((x): x is PbsField => x !== null);
}

// ── Pokémon serialization ──────────────────────────────────────────────────────

type EvolutionPbsFormat = "legacy" | "repeated";

function serializeEvolutionFields(
  evolutions: PokemonEntry["evolutions"],
  format: EvolutionPbsFormat
): PbsField[] {
  if (!evolutions.length) return [];
  if (format === "repeated") {
    return evolutions.map((evolution) => ({
      key: "Evolution",
      value: `${evolution.species},${evolution.method},${evolution.parameter}`,
    }));
  }
  return [{ key: "Evolutions", value: serializeEvolutions(evolutions) }];
}

export function serializePokemon(
  entries: PokemonEntry[],
  evolutionFormat: EvolutionPbsFormat = "legacy"
): {
  pokemon: PbsSection[];
  pokemon_forms: PbsSection[];
  pokemon_metrics: PbsSection[];
} {
  const pokemon: PbsSection[] = [];
  const pokemon_forms: PbsSection[] = [];
  const pokemon_metrics: PbsSection[] = [];

  for (const e of entries) {
    const types = e.type2 ? `${e.type1},${e.type2}` : e.type1;
    const sec: PbsSection = {
      header: e.id,
      fields: fields(
        f("Name", e.name),
        f("Types", types),
        f("BaseStats", serializeBaseStats(e.baseStats)),
        e.evYield ? f("EVs", e.evYield) : null,
        f("GenderRatio", e.genderRatio),
        f("GrowthRate", e.growthRate),
        f("BaseExp", e.expYield),
        f("Abilities", e.abilities.join(",")),
        e.hiddenAbility ? f("HiddenAbilities", e.hiddenAbility) : null,
        f("CatchRate", e.catchRate),
        f("Happiness", e.happiness),
        e.moves.length ? f("Moves", serializeMoves(e.moves)) : null,
        e.tutorMoves.length ? f("TutorMoves", e.tutorMoves.join(",")) : null,
        e.eggMoves.length ? f("EggMoves", e.eggMoves.join(",")) : null,
        e.eggGroups.length ? f("EggGroups", e.eggGroups.join(",")) : null,
        f("HatchSteps", e.hatchSteps),
        f("Height", e.height),
        f("Weight", e.weight),
        f("Color", e.color),
        f("Shape", e.shape),
        e.habitat ? f("Habitat", e.habitat) : null,
        e.category ? f("Category", e.category) : null,
        e.pokedex ? f("Pokedex", e.pokedex) : null,
        e.generation != null ? f("Generation", e.generation) : null,
        ...serializeEvolutionFields(e.evolutions, evolutionFormat),
        e.flags?.length ? f("Flags", e.flags.join(",")) : null,
        e.wildItems?.common ? f("WildItemCommon", e.wildItems.common) : null,
        e.wildItems?.uncommon ? f("WildItemUncommon", e.wildItems.uncommon) : null,
        e.wildItems?.rare ? f("WildItemRare", e.wildItems.rare) : null,
        e.incense ? f("Incense", e.incense) : null,
        e.offspring?.length ? f("Offspring", e.offspring.join(",")) : null,
      ),
    };
    pokemon.push(sec);

    // Forms
    e.forms.forEach((form, idx) => {
      const formTypes = form.type2 ? `${form.type1},${form.type2}` : form.type1;
      const formSec: PbsSection = {
        header: `${e.id},${form.formId ?? idx + 1}`, 
        fields: fields(
          f("FormName", form.formName),
          f("Types", formTypes),
          form.megaStone ? f("MegaStone", form.megaStone) : null,
          form.unmegaForm != null ? f("UnmegaForm", form.unmegaForm) : null,
          form.baseStats ? f("BaseStats", serializeBaseStats(form.baseStats)) : null,
          form.abilities?.length ? f("Abilities", form.abilities.join(",")) : null,
          form.hiddenAbility ? f("HiddenAbilities", form.hiddenAbility) : null,
          form.height != null ? f("Height", form.height) : null,
          form.weight != null ? f("Weight", form.weight) : null,
          form.color ? f("Color", form.color) : null,
          form.pokedex ? f("Pokedex", form.pokedex) : null,
          form.generation != null ? f("Generation", form.generation) : null,
          form.moves?.length ? f("Moves", serializeMoves(form.moves)) : null,
          ...serializeEvolutionFields(form.evolutions ?? [], evolutionFormat),
        ),
      };
      pokemon_forms.push(formSec);
    });

    // Metrics
    if (e.metrics) {
      const m = e.metrics;
      pokemon_metrics.push({
        header: e.id,
        fields: fields(
          f("FrontSprite", `${m.frontSpriteOffset[0]},${m.frontSpriteOffset[1]}`),
          f("BackSprite", `${m.backSpriteOffset[0]},${m.backSpriteOffset[1]}`),
          f("ShadowX", m.shadowX),
          f("ShadowSize", m.shadowSize),
          m.frontSpriteAltitude !== 0 ? f("FrontSpriteAltitude", m.frontSpriteAltitude) : null,
        ),
      });
    }
  }

  return { pokemon, pokemon_forms, pokemon_metrics };
}

// Preserve PBS keys this editor does not understand yet. This is especially
// important for newer Essentials releases and project-specific extensions.
function mergeUnknownFields(
  generated: PbsSection[],
  existing: PbsSection[],
  knownKeys: Set<string>
): PbsSection[] {
  const existingByHeader = new Map(existing.map((section) => [section.header, section]));
  return generated.map((section) => {
    const original = existingByHeader.get(section.header);
    if (!original) return section;
    const unknown = original.fields.filter((field) => !knownKeys.has(field.key));
    return { ...section, fields: [...section.fields, ...unknown] };
  });
}

const POKEMON_KNOWN_FIELDS = new Set([
  "Name", "Types", "BaseStats", "EVs", "GenderRatio", "GrowthRate", "BaseExp",
  "Abilities", "HiddenAbilities", "CatchRate", "Happiness", "Moves", "TutorMoves",
  "EggMoves", "EggGroups", "HatchSteps", "Height", "Weight", "Color", "Shape",
  "Habitat", "Category", "Pokedex", "Generation", "Evolution", "Evolutions",
  "Flags", "WildItemCommon", "WildItemUncommon", "WildItemRare", "Incense", "Offspring",
]);
const POKEMON_FORM_KNOWN_FIELDS = new Set([
  "FormName", "Types", "MegaStone", "UnmegaForm", "BaseStats", "Abilities",
  "HiddenAbilities", "Height", "Weight", "Color", "Pokedex", "Generation",
  "Moves", "Evolution", "Evolutions",
]);
const POKEMON_METRIC_KNOWN_FIELDS = new Set([
  "FrontSprite", "BackSprite", "ShadowX", "ShadowSize", "FrontSpriteAltitude",
]);

export async function savePokemon(projectPath: string, entries: PokemonEntry[]): Promise<void> {
  // Preserve the evolution layout already used by the project. New/empty projects
  // default to the Essentials v22 repeated Evolution = format.
  const [existingPokemon, existingForms] = await Promise.all([
    loadPbsFile(projectPath, "pokemon.txt"),
    loadPbsFile(projectPath, "pokemon_forms.txt"),
  ]);
  const existingFields = [...existingPokemon, ...existingForms].flatMap((section) => section.fields);
  const hasV22EvolutionFields = existingFields.some((field) => field.key === "Evolution");
  const hasLegacyEvolutionFields = existingFields.some((field) => field.key === "Evolutions");
  const evolutionFormat: EvolutionPbsFormat = hasV22EvolutionFields || !hasLegacyEvolutionFields
    ? "repeated"
    : "legacy";
  const serialized = serializePokemon(entries, evolutionFormat);
  const pokemon = mergeUnknownFields(serialized.pokemon, existingPokemon, POKEMON_KNOWN_FIELDS);
  const pokemon_forms = mergeUnknownFields(serialized.pokemon_forms, existingForms, POKEMON_FORM_KNOWN_FIELDS);
  const existingMetrics = await loadPbsFile(projectPath, "pokemon_metrics.txt");
  const pokemon_metrics = mergeUnknownFields(serialized.pokemon_metrics, existingMetrics, POKEMON_METRIC_KNOWN_FIELDS);
  await Promise.all([
    savePbsFile(projectPath, "pokemon.txt", pokemon),
    savePbsFile(projectPath, "pokemon_forms.txt", pokemon_forms),
    savePbsFile(projectPath, "pokemon_metrics.txt", pokemon_metrics),
  ]);
}

// ── Moves serialization ────────────────────────────────────────────────────────

export async function saveMoves(projectPath: string, entries: MoveEntry[]): Promise<void> {
  const sections: PbsSection[] = entries.map((e) => ({
    header: e.id,
    fields: fields(
      f("Name", e.name),
      f("Type", e.type),
      f("Category", e.category),
      e.power !== 0 ? f("Power", e.power) : null,
      f("Accuracy", e.accuracy),
      f("TotalPP", e.pp),
      f("Target", e.target),
      e.priority !== 0 ? f("Priority", e.priority) : null,
      f("FunctionCode", e.functionCode),
      e.effectChance !== 0 ? f("EffectChance", e.effectChance) : null,
      e.flags.length ? f("Flags", e.flags.join(",")) : null,
      f("Description", e.description),
    ),
  }));
  const existing = await loadPbsFile(projectPath, "moves.txt");
  const known = new Set(["Name", "Type", "Category", "Power", "Accuracy", "TotalPP", "Target", "Priority", "FunctionCode", "EffectChance", "Flags", "Description"]);
  await savePbsFile(projectPath, "moves.txt", mergeUnknownFields(sections, existing, known));
}

// ── Abilities serialization ────────────────────────────────────────────────────

export async function saveAbilities(projectPath: string, entries: AbilityEntry[]): Promise<void> {
  const sections: PbsSection[] = entries.map((e) => ({
    header: e.id,
    fields: fields(
      f("Name", e.name),
      f("Description", e.description),
      e.flags.length ? f("Flags", e.flags.join(",")) : null,
    ),
  }));
  const existing = await loadPbsFile(projectPath, "abilities.txt");
  const known = new Set(["Name", "Description", "Flags"]);
  await savePbsFile(projectPath, "abilities.txt", mergeUnknownFields(sections, existing, known));
}

// ── Items serialization ────────────────────────────────────────────────────────

export async function saveItems(projectPath: string, entries: ItemEntry[]): Promise<void> {
  const sections: PbsSection[] = entries.map((e) => ({
    header: e.id,
    fields: fields(
      f("Name", e.name),
      f("NamePlural", e.namePlural),
      f("Pocket", e.pocket),
      f("Price", e.price),
      e.sellPrice != null ? f("SellPrice", e.sellPrice) : null,
      e.bpPrice != null ? f("BPPrice", e.bpPrice) : null,
      e.fieldUse ? f("FieldUse", e.fieldUse) : null,
      e.battleUse ? f("BattleUse", e.battleUse) : null,
      e.consumable === false ? f("Consumable", "false") : null,
      e.move ? f("Move", e.move) : null,
      f("Description", e.description),
      e.flags.length ? f("Flags", e.flags.join(",")) : null,
    ),
  }));
  const existing = await loadPbsFile(projectPath, "items.txt");
  const known = new Set(["Name", "NamePlural", "Pocket", "Price", "SellPrice", "BPPrice", "FieldUse", "BattleUse", "Consumable", "Move", "Description", "Flags"]);
  await savePbsFile(projectPath, "items.txt", mergeUnknownFields(sections, existing, known));
}

// ── Types serialization ────────────────────────────────────────────────────────

export async function saveTypes(projectPath: string, entries: TypeEntry[]): Promise<void> {
  const sections: PbsSection[] = entries.map((e) => ({
    header: e.id,
    fields: fields(
      f("Name", e.name),
      f("IconPosition", e.iconPosition),
      e.isSpecial ? f("IsSpecialType", "true") : null,
      e.isPseudoType ? f("IsPseudoType", "true") : null,
      e.weaknesses.length ? f("Weaknesses", e.weaknesses.join(",")) : null,
      e.resistances.length ? f("Resistances", e.resistances.join(",")) : null,
      e.immunities.length ? f("Immunities", e.immunities.join(",")) : null,
      e.flags?.length ? f("Flags", e.flags.join(",")) : null,
    ),
  }));
  const existing = await loadPbsFile(projectPath, "types.txt");
  const known = new Set(["Name", "IconPosition", "IsSpecialType", "IsPseudoType", "Weaknesses", "Resistances", "Immunities", "Flags"]);
  await savePbsFile(projectPath, "types.txt", mergeUnknownFields(sections, existing, known));
}

// ── Trainers serialization ─────────────────────────────────────────────────────

function serializeTrainerPokemon(team: TrainerPokemon[]): PbsField[] {
  const result: PbsField[] = [];
  for (const poke of team) {
    result.push({ key: "Pokemon", value: `${poke.species},${poke.level}` });
    if (poke.nickname) result.push({ key: "Name", value: poke.nickname });
    if (poke.moves.length) result.push({ key: "Moves", value: poke.moves.join(",") });
    if (poke.heldItem) result.push({ key: "Item", value: poke.heldItem });
    if (poke.ability) result.push({ key: "Ability", value: poke.ability });
    if (poke.abilityIndex != null) result.push({ key: "AbilityIndex", value: String(poke.abilityIndex) });
    if (poke.gender) result.push({ key: "Gender", value: poke.gender });
    if (poke.nature) result.push({ key: "Nature", value: poke.nature });
    if (poke.form != null) result.push({ key: "Form", value: String(poke.form) });
    if (poke.happiness != null) result.push({ key: "Happiness", value: String(poke.happiness) });
    if (poke.shiny) result.push({ key: "Shiny", value: "yes" });
    if (poke.superShiny) result.push({ key: "SuperShiny", value: "yes" });
    if (poke.shadow) result.push({ key: "Shadow", value: "yes" });
    if (poke.ball) result.push({ key: "Ball", value: poke.ball });
    if (poke.ivs) result.push({ key: "IV", value: serializeBaseStats(poke.ivs) });
    if (poke.evs) result.push({ key: "EV", value: serializeBaseStats(poke.evs) });
    result.push(...(poke.extraFields ?? []));
  }
  return result;
}

export async function saveTrainers(
  projectPath: string,
  trainers: TrainerEntry[],
  trainerTypes: TrainerTypeEntry[]
): Promise<void> {
  const trainerSections: PbsSection[] = trainers.map((t) => ({
    header: t.id,
    fields: fields(
      f("LoseText", t.loseText),
      t.items.length ? f("Items", t.items.join(",")) : null,
      ...(t.extraFields ?? []),
      ...serializeTrainerPokemon(t.team),
    ),
  }));

  const typeSections: PbsSection[] = trainerTypes.map((tt) => ({
    header: tt.id,
    fields: fields(
      f("Name", tt.name),
      f("Gender", tt.gender),
      f("BaseMoney", tt.baseMoney),
      f("SkillLevel", tt.skillLevel),
      tt.battleBGM ? f("BattleBGM", tt.battleBGM) : null,
      tt.victoryBGM ? f("VictoryBGM", tt.victoryBGM) : null,
      tt.introBGM ? f("IntroBGM", tt.introBGM) : null,
      tt.maxSize != null ? f("MaxSize", tt.maxSize) : null,
      tt.pokeBall ? f("PokeBall", tt.pokeBall) : null,
      tt.flags?.length ? f("Flags", tt.flags.join(",")) : null,
    ),
  }));

  await Promise.all([
    savePbsFile(projectPath, "trainers.txt", trainerSections),
    savePbsFile(projectPath, "trainer_types.txt", mergeUnknownFields(
      typeSections,
      await loadPbsFile(projectPath, "trainer_types.txt"),
      new Set(["Name", "Gender", "BaseMoney", "SkillLevel", "BattleBGM", "VictoryBGM", "VictorySE", "IntroBGM", "IntroSE", "MaxSize", "PokeBall", "Flags"])
    )),
  ]);
}

// ── Encounters serialization ───────────────────────────────────────────────────

export async function saveEncounters(projectPath: string, entries: EncounterEntry[]): Promise<void> {
  const lines: string[] = [
    "# See the documentation on the wiki to learn how to edit this file.",
  ];
  for (const e of entries) {
    lines.push("#-------------------------------");
    const header = e.mapVersion != null ? `[${e.mapId},${e.mapVersion}]` : `[${e.mapId}]`;
    lines.push(`${header} # ${e.mapName}`);
    for (const table of e.tables) {
      // Keep empty tables too: users may be building them incrementally, and
      // an empty registered table is still meaningful PBS data.
      // Preserve the encounter trigger chance from the type line (e.g. Land,21).
      // Slot probabilities are relative weights and must not be summed into this value.
      const typeLine = table.density != null ? `${table.type},${table.density}` : table.type;
      lines.push(typeLine);
      for (const slot of table.slots) {
        const lvl = slot.minLevel === slot.maxLevel
          ? String(slot.minLevel)
          : `${slot.minLevel},${slot.maxLevel}`;
        lines.push(`    ${slot.probability},${slot.species},${lvl}`);
      }
    }
  }
  await writeRawPbsFile(projectPath, "encounters.txt", lines.join("\n") + "\n");
}

// ── Map Metadata serialization ─────────────────────────────────────────────────

export async function saveMapMeta(projectPath: string, entries: MapMetaEntry[]): Promise<void> {
  const sections: PbsSection[] = entries.map((e) => ({
    header: String(e.mapId),
    fields: fields(
      f("Name", e.mapName),
      e.outdoor ? f("Outdoor", "true") : null,
      e.showArea ? f("ShowArea", "true") : null,
      e.canBicycle ? f("Bicycle", "true") : null,
      e.bicycleAlways ? f("BicycleAlways", "true") : null,
      e.bicycleBridge ? f("BicycleBridge", "true") : null,
      e.canFly ? f("Fly", "true") : null,
      e.diveMap != null ? f("DiveMap", e.diveMap) : null,
      e.healingSpot ? f("HealingSpot", e.healingSpot.join(",")) : null,
      e.mapPosition ? f("MapPosition", `${e.mapRegion ?? 0},${e.mapPosition[0]},${e.mapPosition[1]}`) : null,
      e.mapSize ? f("MapSize", e.mapSize.join(",")) : null,
      e.weather
        ? f("Weather", e.weatherChance != null ? `${e.weather},${e.weatherChance}` : e.weather)
        : null,
      e.environment ? f("Environment", e.environment) : null,
      e.battleBacks?.ground ? f("BattleBack", e.battleBacks.ground) : null,
      e.defaultFlyTo != null ? f("DefaultFlyTo", e.defaultFlyTo) : null,
      e.parent != null ? f("Parent", e.parent) : null,
      e.safariMap ? f("SafariMap", "true") : null,
      e.safariBattle ? f("SafariBattle", "true") : null,
      e.snapEdges ? f("SnapEdges", "true") : null,
      e.stillReflections ? f("StillReflections", "true") : null,
      e.dungeon ? f("Dungeon", "true") : null,
      e.darkMap ? f("DarkMap", "true") : null,
      e.mapFlags?.length ? f("Flags", e.mapFlags.join(",")) : null,
    ),
  }));
  const existing = await loadPbsFile(projectPath, "map_metadata.txt");
  const known = new Set(["Name", "Outdoor", "ShowArea", "Bicycle", "BicycleAlways", "BicycleBridge", "Fly", "DiveMap", "HealingSpot", "MapPosition", "MapSize", "Weather", "Environment", "BattleBack", "DefaultFlyTo", "Parent", "SafariMap", "SafariBattle", "SnapEdges", "StillReflections", "Dungeon", "DarkMap", "Flags"]);
  await savePbsFile(projectPath, "map_metadata.txt", mergeUnknownFields(sections, existing, known));
}

// ── Global Metadata serialization ─────────────────────────────────────────────

export async function saveMetadata(projectPath: string, meta: MetadataEntry): Promise<void> {
  const home = [meta.startingMap, meta.startingX, meta.startingY, meta.startingDirection].join(",");

  const sections: PbsSection[] = [];

  // Section [0] — global
  sections.push({
    header: "0",
    fields: fields(
      f("Home", home),
      meta.startMoney != null ? f("StartMoney", meta.startMoney) : null,
      meta.startItemStorage?.length ? f("StartItemStorage", meta.startItemStorage.join(",")) : null,
      meta.storageCreator ? f("StorageCreator", meta.storageCreator) : null,
      meta.regionMaps.length ? f("RegionMap", meta.regionMaps.join(",")) : null,
      meta.townMapBitmap ? f("TownMapBitmap", meta.townMapBitmap) : null,
      meta.wildBattleBGM ? f("WildBattleBGM", meta.wildBattleBGM) : null,
      meta.trainerBattleBGM ? f("TrainerBattleBGM", meta.trainerBattleBGM) : null,
      meta.wildVictoryBGM ? f("WildVictoryBGM", meta.wildVictoryBGM) : null,
      meta.trainerVictoryBGM ? f("TrainerVictoryBGM", meta.trainerVictoryBGM) : null,
      meta.wildCaptureME ? f("WildCaptureME", meta.wildCaptureME) : null,
      meta.surfBGM ? f("SurfBGM", meta.surfBGM) : null,
      meta.bicycleBGM ? f("BicycleBGM", meta.bicycleBGM) : null,
    ),
  });

  // Sections [1], [2], ... — player characters
  meta.playerChars.forEach((char, idx) => {
    const charHome = char.home
      ? [char.home[0], char.home[1], char.home[2], char.home[3]].join(",")
      : null;
    sections.push({
      header: String(idx + 1),
      fields: fields(
        f("TrainerType", char.trainerType),
        f("WalkCharset", char.walkCharset),
        char.runCharset ? f("RunCharset", char.runCharset) : null,
        char.cycleCharset ? f("CycleCharset", char.cycleCharset) : null,
        char.surfCharset ? f("SurfCharset", char.surfCharset) : null,
        char.diveCharset ? f("DiveCharset", char.diveCharset) : null,
        char.fishCharset ? f("FishCharset", char.fishCharset) : null,
        char.surfFishCharset ? f("SurfFishCharset", char.surfFishCharset) : null,
        charHome ? f("Home", charHome) : null,
      ),
    });
  });

  const existing = await loadPbsFile(projectPath, "metadata.txt");
  const known = new Set(["Home", "StartMoney", "StartItemStorage", "StorageCreator", "RegionMap", "TownMapBitmap", "WildBattleBGM", "TrainerBattleBGM", "WildVictoryBGM", "TrainerVictoryBGM", "WildCaptureME", "SurfBGM", "BicycleBGM", "TrainerType", "WalkCharset", "RunCharset", "CycleCharset", "SurfCharset", "DiveCharset", "FishCharset", "SurfFishCharset"]);
  await savePbsFile(projectPath, "metadata.txt", mergeUnknownFields(sections, existing, known));
}
