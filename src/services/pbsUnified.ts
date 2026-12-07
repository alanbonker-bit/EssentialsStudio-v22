/**
 * PBS Unified Loader — merges raw PbsSection[] from PBS files into typed entities.
 * Supports PE v21.1 and v22 PBS field names and evolution formats.
 */
import { loadPbsFile, readRawPbsFile } from "./tauriApi";
import type { PbsField } from "../types/pbsTypes";
import type {
  PokemonEntry, MoveEntry, AbilityEntry, ItemEntry, TypeEntry,
  TrainerEntry, TrainerTypeEntry, EncounterEntry,
  MapMetaEntry, MetadataEntry, PlayerChar,
  BaseStats, LearnMove, Evolution, PokemonForm, TrainerPokemon, EncounterTable,
} from "../types/pbsEntityTypes";

// ── Field helpers ─────────────────────────────────────────────────────────────

// Loaders call field*(sec.fields, ...) dozens of times per section. A naive
// .find() is O(n) per call; cache a key→value Map per fields array (keyed on the
// array's identity so it's GC'd with the section). First match wins, matching the
// previous .find() semantics for keys that appear more than once.
const fieldMapCache = new WeakMap<PbsField[], Map<string, string>>();
function fieldMap(fields: PbsField[]): Map<string, string> {
  let m = fieldMapCache.get(fields);
  if (!m) {
    m = new Map();
    for (const f of fields) if (!m.has(f.key)) m.set(f.key, f.value);
    fieldMapCache.set(fields, m);
  }
  return m;
}

function field(fields: PbsField[], key: string): string {
  return fieldMap(fields).get(key) ?? "";
}

// Unlike field(), this returns every occurrence in source order. PBS permits
// repeated keys for some properties (notably v22's Evolution entries).
function fieldValues(fields: PbsField[], key: string): string[] {
  return fields.filter((f) => f.key === key).map((f) => f.value);
}

function fieldOr(fields: PbsField[], key: string, fallback: string): string {
  return fieldMap(fields).get(key) ?? fallback;
}

function fieldNum(fields: PbsField[], key: string, fallback = 0): number {
  const v = fieldMap(fields).get(key);
  if (!v) return fallback;
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : fallback;
}

// Parse numeric PBS values defensively. Invalid user-edited or extension data
// should fall back to the same defaults used for missing fields, not propagate NaN.
function parseIntOr(value: string, fallback: number): number {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function parseFloatOr(value: string, fallback: number): number {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

// Optional database fields should stay undefined when absent or malformed;
// never leak NaN into editor controls or serialized PBS output.
function parseOptionalInt(value: string): number | undefined {
  if (!value.trim()) return undefined;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function fieldBool(fields: PbsField[], key: string): boolean {
  const v = (fieldMap(fields).get(key) ?? "").toLowerCase();
  return v === "true" || v === "yes" || v === "1";
}

function fieldList(fields: PbsField[], key: string): string[] {
  const v = field(fields, key);
  if (!v) return [];
  return v.split(",").map((s) => s.trim()).filter(Boolean);
}

// ── Parse helpers (exported for use in distributor) ───────────────────────────

/**
 * PE v21.1 BaseStats order: HP, Atk, Def, Speed, SpAtk, SpDef
 */
export function parseBaseStats(csv: string): BaseStats {
  const parsed = csv.split(",").map((part) => Number.parseInt(part.trim(), 10));
  // Nullish coalescing alone doesn't handle NaN: malformed or blank PBS
  // columns would otherwise leak NaN into the editor and back into saved data.
  const stat = (index: number): number => {
    const value = parsed[index];
    return value !== undefined && Number.isFinite(value) ? value : 0;
  };
  return {
    hp:  stat(0),
    atk: stat(1),
    def: stat(2),
    spe: stat(3),  // Speed is 4th in PE
    spa: stat(4),  // SpAtk is 5th
    spd: stat(5),  // SpDef is 6th
  };
}

export function serializeBaseStats(s: BaseStats): string {
  // Write in PE order: HP, Atk, Def, Spe, SpAtk, SpDef
  return `${s.hp},${s.atk},${s.def},${s.spe},${s.spa},${s.spd}`;
}

/** Parse "level,MOVE,level,MOVE,..." learnset */
export function parseMoves(raw: string): LearnMove[] {
  const parts = raw.split(",").map((p) => p.trim()).filter(Boolean);
  const moves: LearnMove[] = [];
  for (let i = 0; i + 1 < parts.length; i += 2) {
    const level = parseInt(parts[i], 10);
    if (!isNaN(level)) moves.push({ level, move: parts[i + 1] });
  }
  return moves;
}

export function serializeMoves(moves: LearnMove[]): string {
  return moves.map((m) => `${m.level},${m.move}`).join(",");
}

/** Parse "SPECIES,Method,Param,..." evolution string */
export function parseEvolutions(raw: string): Evolution[] {
  // Keep empty CSV columns: some methods (e.g. HappinessDay) have no parameter,
  // and dropping that empty slot would shift every evolution that follows it.
  const parts = raw.split(",").map((p) => p.trim());
  const evolutions: Evolution[] = [];
  for (let i = 0; i + 1 < parts.length; i += 3) {
    if (!parts[i] || !parts[i + 1]) continue;
    evolutions.push({
      species: parts[i],
      method: parts[i + 1],
      parameter: parts[i + 2] ?? "",
    });
  }
  return evolutions;
}

function parseEvolutionEntry(raw: string): Evolution | undefined {
  const parts = raw.split(",").map((p) => p.trim());
  if (!parts[0] || !parts[1]) return undefined;
  return {
    species: parts[0],
    method: parts[1],
    parameter: parts[2] ?? "",
  };
}

export function serializeEvolutions(evolutions: Evolution[]): string {
  return evolutions.map((e) => `${e.species},${e.method},${e.parameter}`).join(",");
}

/**
 * Read both PBS evolution layouts:
 * - PE v21.1: Evolutions = SPECIES,Method,Param[,SPECIES,Method,Param...]
 * - PE v22:   Evolution = SPECIES,Method,Param (one field per evolution)
 *
 * Prefer the v22 repeated field when present, but retain the legacy fallback.
 */
export function parseEvolutionFields(fields: PbsField[]): Evolution[] {
  const repeated = fieldValues(fields, "Evolution");
  if (repeated.length) {
    return repeated
      .map((value) => parseEvolutionEntry(value))
      .filter((evolution): evolution is Evolution => evolution !== undefined);
  }
  return parseEvolutions(field(fields, "Evolutions"));
}

/** Parse trainer header "TYPE,Name[,Version]" */
export function parseTrainerHeader(header: string): { type: string; name: string; version: number } {
  const parts = header.split(",").map((p) => p.trim());
  return {
    type: parts[0] ?? "",
    name: parts[1] ?? "",
    version: parts[2] ? parseIntOr(parts[2], 0) : 0,
  };
}

export function serializeTrainerHeader(type: string, name: string, version: number): string {
  return version > 0 ? `${type},${name},${version}` : `${type},${name}`;
}

/**
 * Parse trainer team from section fields.
 * PE v21.1 uses multiple `Pokemon = SPECIES,LEVEL` fields with following property fields.
 * The Rust parser stores all `key=value` lines including duplicates in order.
 */
export function parseTrainerTeam(fields: PbsField[]): TrainerPokemon[] {
  const team: TrainerPokemon[] = [];
  let current: TrainerPokemon | null = null;

  // Trainer-level field keys to skip when grouping pokemon properties
  const TRAINER_KEYS = new Set(["LoseText", "Items", "DoubleBattle", "AILevel", "BattlerAlly"]);

  for (const f of fields) {
    if (f.key === "Pokemon") {
      if (current) team.push(current);
      const [species, levelStr] = f.value.split(",").map((s) => s.trim());
      current = { species: species ?? "", level: parseIntOr(levelStr ?? "1", 1), moves: [], extraFields: [] };
    } else if (current && !TRAINER_KEYS.has(f.key)) {
      switch (f.key) {
        case "Moves":
          current.moves = f.value.split(",").map((s) => s.trim()).filter(Boolean);
          break;
        case "Item":
          current.heldItem = f.value;
          break;
        case "AbilityIndex":
          current.abilityIndex = parseOptionalInt(f.value);
          break;
        case "Ability":
          current.ability = f.value;
          break;
        case "Gender":
          current.gender = f.value;
          break;
        case "Nature":
          current.nature = f.value;
          break;
        case "Form":
          current.form = parseOptionalInt(f.value);
          break;
        case "Happiness":
          current.happiness = parseOptionalInt(f.value);
          break;
        case "Shiny":
          current.shiny = f.value.toLowerCase() === "yes" || f.value.toLowerCase() === "true";
          break;
        case "SuperShiny":
          current.superShiny = f.value.toLowerCase() === "yes" || f.value.toLowerCase() === "true";
          break;
        case "Name":
          current.nickname = f.value;
          break;
        case "Ball":
          current.ball = f.value;
          break;
        case "Shadow":
          current.shadow = f.value.toLowerCase() === "yes" || f.value.toLowerCase() === "true";
          break;
        case "IV":
          current.ivs = parseBaseStats(f.value);
          break;
        case "EV":
          current.evs = parseBaseStats(f.value);
          break;
        default:
          current.extraFields ??= [];
          current.extraFields.push({ key: f.key, value: f.value });
          break;
      }
    }
  }
  if (current) team.push(current);
  return team;
}

// ── Encounters raw parser ─────────────────────────────────────────────────────

/**
 * Parse PE v21.1 encounters.txt raw format.
 * Format:
 *   [MapID] # optional comment          — or [MapID,Version]
 *   EncounterType[,density]             — density is optional
 *       probability,SPECIES,minLevel[,maxLevel]
 */
export function parseEncountersRaw(text: string): EncounterEntry[] {
  const entries: EncounterEntry[] = [];
  let current: EncounterEntry | null = null;
  let currentTable: EncounterTable | null = null;

  // Encounter types are extensible in Essentials projects. Treat every
  // non-indented line inside a map section as a table header so custom
  // EncounterType registrations survive load/edit/save cycles.


  for (const rawLine of text.split("\n")) {
    const line = rawLine.trimEnd();
    const trimmed = line.trim();

    if (!trimmed || trimmed.startsWith("#")) continue;

    // Section header: [MapID] or [MapID,Version]
    const headerMatch = trimmed.match(/^\[(\d+)(?:,(\d+))?\]/);
    if (headerMatch) {
      if (currentTable && current) current.tables.push(currentTable);
      if (current) entries.push(current);
      currentTable = null;
      const mapId = parseIntOr(headerMatch[1], 0);
      const mapVersion = headerMatch[2] ? parseIntOr(headerMatch[2], 0) : undefined;
      current = { mapId, mapVersion, mapName: `Map ${mapId}`, tables: [] };
      continue;
    }

    if (!current) continue;

    const isIndented = rawLine.startsWith(" ") || rawLine.startsWith("\t");
    if (!isIndented) {
      if (currentTable) current.tables.push(currentTable);
      currentTable = null;

      // Type line — "TypeName" or "TypeName,density"
      const parts = trimmed.split(",");
      const typeName = parts[0].trim();
      const densityRaw = parts[1]?.trim();
      const parsedDensity = densityRaw ? Number.parseInt(densityRaw, 10) : Number.NaN;
      if (typeName) {
        currentTable = {
          type: typeName,
          density: Number.isFinite(parsedDensity) ? parsedDensity : undefined,
          slots: [],
        };
      }
      continue;
    }

    // Indented slot line
    if (currentTable) {
      const parts = trimmed.split(",").map((p) => p.trim());
      const prob = parseOptionalInt(parts[0] ?? "");
      const species = parts[1] ?? "";
      const minLevel = parseIntOr(parts[2] ?? "1", 1);
      const maxLevel = parseIntOr(parts[3] ?? parts[2] ?? "1", minLevel);
      if (species && prob != null) {
        currentTable.slots.push({ probability: prob, species, minLevel, maxLevel });
      }
    }
  }

  if (currentTable && current) current.tables.push(currentTable);
  if (current) entries.push(current);

  return entries;
}

// ── Loaders ───────────────────────────────────────────────────────────────────

const TYPE_COLORS: Record<string, string> = {
  NORMAL:   "#A8A878", FIRE:     "#F08030", WATER:    "#6890F0",
  ELECTRIC: "#F8D030", GRASS:    "#78C850", ICE:      "#98D8D8",
  FIGHTING: "#C03028", POISON:   "#A040A0", GROUND:   "#E0C068",
  FLYING:   "#A890F0", PSYCHIC:  "#F85888", BUG:      "#A8B820",
  ROCK:     "#B8A038", GHOST:    "#705898", DRAGON:   "#7038F8",
  DARK:     "#705848", STEEL:    "#B8B8D0", FAIRY:    "#EE99AC",
};

/** Load pokemon.txt + pokemon_forms.txt + pokemon_metrics.txt → PokemonEntry[] */
export async function loadPokemon(projectPath: string): Promise<PokemonEntry[]> {
  const [baseSections, formSections, metricSections] = await Promise.all([
    loadPbsFile(projectPath, "pokemon.txt"),
    loadPbsFile(projectPath, "pokemon_forms.txt"),
    loadPbsFile(projectPath, "pokemon_metrics.txt"),
  ]);

  // Build form map: SPECIES -> form list
  const formMap = new Map<string, PokemonForm[]>();
  for (const sec of formSections) {
    const [speciesId] = sec.header.split(",").map((s) => s.trim());
    if (!speciesId) continue;
    const typesRaw = field(sec.fields, "Types");
    const types = typesRaw.split(",").map((s) => s.trim()).filter(Boolean);
    const form: PokemonForm = {
      formId: parseIntOr(sec.header.split(",")[1] ?? "1", 1) || 1,
      formName: fieldOr(sec.fields, "FormName", `Form ${sec.header.split(",")[1] ?? "0"}`),
      type1: types[0] ?? "NORMAL",
      type2: types[1] || undefined,
      megaStone: field(sec.fields, "MegaStone") || undefined,
      unmegaForm: parseOptionalInt(field(sec.fields, "UnmegaForm")),
      pokedex: field(sec.fields, "Pokedex") || undefined,
      color: field(sec.fields, "Color") || undefined,
      generation: parseOptionalInt(field(sec.fields, "Generation")),
    };
    const statsRaw = field(sec.fields, "BaseStats");
    if (statsRaw) form.baseStats = parseBaseStats(statsRaw);
    const abilitiesRaw = field(sec.fields, "Abilities");
    if (abilitiesRaw) form.abilities = abilitiesRaw.split(",").map((s) => s.trim()).filter(Boolean);
    const hiddenRaw = field(sec.fields, "HiddenAbilities");
    if (hiddenRaw) form.hiddenAbility = hiddenRaw;
    const heightRaw = field(sec.fields, "Height");
    if (heightRaw) form.height = parseFloatOr(heightRaw, 0);
    const weightRaw = field(sec.fields, "Weight");
    if (weightRaw) form.weight = parseFloatOr(weightRaw, 0);
    const movesRaw = field(sec.fields, "Moves");
    if (movesRaw) form.moves = parseMoves(movesRaw);
    const formEvolutions = parseEvolutionFields(sec.fields);
    if (formEvolutions.length) form.evolutions = formEvolutions;
    if (!formMap.has(speciesId)) formMap.set(speciesId, []);
    formMap.get(speciesId)!.push(form);
  }

  // Build metrics map
  const metricsMap = new Map<string, PokemonEntry["metrics"]>();
  for (const sec of metricSections) {
    const [speciesId] = sec.header.split(",").map((s) => s.trim());
    if (!speciesId) continue;
    const foParts = fieldOr(sec.fields, "FrontSprite", "0,0").split(",").map((s) => parseIntOr(s.trim(), 0));
    const boParts = fieldOr(sec.fields, "BackSprite", "0,0").split(",").map((s) => parseIntOr(s.trim(), 0));
    metricsMap.set(speciesId, {
      frontSpriteOffset: [foParts[0] ?? 0, foParts[1] ?? 0],
      backSpriteOffset:  [boParts[0] ?? 0, boParts[1] ?? 0],
      shadowX:    parseIntOr(fieldOr(sec.fields, "ShadowX", "0"), 0),
      shadowSize: parseIntOr(fieldOr(sec.fields, "ShadowSize", "2"), 2),
      frontSpriteAltitude: parseIntOr(fieldOr(sec.fields, "FrontSpriteAltitude", "0"), 0),
    });
  }

  const entries: PokemonEntry[] = [];
  for (const sec of baseSections) {
    const id = sec.header;
    const typesRaw = field(sec.fields, "Types");
    const types = typesRaw.split(",").map((s) => s.trim()).filter(Boolean);
    const statsRaw = field(sec.fields, "BaseStats");

    // Wild items
    const wildCommon = field(sec.fields, "WildItemCommon");
    const wildUncommon = field(sec.fields, "WildItemUncommon");
    const wildRare = field(sec.fields, "WildItemRare");
    const wildItems = (wildCommon || wildUncommon || wildRare)
      ? { common: wildCommon || undefined, uncommon: wildUncommon || undefined, rare: wildRare || undefined }
      : undefined;

    entries.push({
      id,
      name: fieldOr(sec.fields, "Name", id),
      type1: types[0] ?? "NORMAL",
      type2: types[1] || undefined,
      baseStats: statsRaw ? parseBaseStats(statsRaw) : { hp: 0, atk: 0, def: 0, spe: 0, spa: 0, spd: 0 },
      evYield: field(sec.fields, "EVs"),
      abilities: fieldList(sec.fields, "Abilities"),
      hiddenAbility: field(sec.fields, "HiddenAbilities") || undefined,
      genderRatio: fieldOr(sec.fields, "GenderRatio", "FemaleOneEighth"),
      catchRate: parseIntOr(fieldOr(sec.fields, "CatchRate", "45"), 45),
      happiness: parseIntOr(fieldOr(sec.fields, "Happiness", "70"), 70),
      expYield: parseIntOr(fieldOr(sec.fields, "BaseExp", "64"), 64),
      growthRate: fieldOr(sec.fields, "GrowthRate", "Medium"),
      eggGroups: fieldList(sec.fields, "EggGroups"),
      hatchSteps: parseIntOr(fieldOr(sec.fields, "HatchSteps", "1"), 1),
      height: parseFloatOr(fieldOr(sec.fields, "Height", "0.1"), 0.1),
      weight: parseFloatOr(fieldOr(sec.fields, "Weight", "0.1"), 0.1),
      moves: parseMoves(field(sec.fields, "Moves")),
      tutorMoves: fieldList(sec.fields, "TutorMoves"),
      eggMoves: fieldList(sec.fields, "EggMoves"),
      evolutions: parseEvolutionFields(sec.fields),
      color: fieldOr(sec.fields, "Color", "Red"),
      shape: fieldOr(sec.fields, "Shape", "Quadruped"),
      habitat: field(sec.fields, "Habitat") || undefined,
      category: field(sec.fields, "Category") || undefined,
      pokedex: field(sec.fields, "Pokedex") || undefined,
      generation: parseOptionalInt(field(sec.fields, "Generation")),
      flags: fieldList(sec.fields, "Flags"),
      wildItems,
      incense: field(sec.fields, "Incense") || undefined,
      offspring: fieldList(sec.fields, "Offspring").length ? fieldList(sec.fields, "Offspring") : undefined,
      forms: formMap.get(id) ?? [],
      metrics: metricsMap.get(id),
    });
  }
  return entries;
}

/** Load moves.txt → MoveEntry[] */
export async function loadMoves(projectPath: string): Promise<MoveEntry[]> {
  const sections = await loadPbsFile(projectPath, "moves.txt");
  return sections.map((sec) => ({
    id: sec.header,
    name: fieldOr(sec.fields, "Name", sec.header),
    type: fieldOr(sec.fields, "Type", "NORMAL"),
    category: fieldOr(sec.fields, "Category", "Physical"),
    power: parseIntOr(fieldOr(sec.fields, "Power", "0"), 0),
    accuracy: parseIntOr(fieldOr(sec.fields, "Accuracy", "100"), 100),
    pp: parseIntOr(fieldOr(sec.fields, "TotalPP", "5"), 5),
    target: fieldOr(sec.fields, "Target", "NearOther"),
    priority: parseIntOr(fieldOr(sec.fields, "Priority", "0"), 0),
    functionCode: fieldOr(sec.fields, "FunctionCode", "None"),
    effectChance: parseIntOr(fieldOr(sec.fields, "EffectChance", "0"), 0),
    flags: fieldList(sec.fields, "Flags"),
    description: fieldOr(sec.fields, "Description", ""),
  }));
}

/** Load abilities.txt → AbilityEntry[] */
export async function loadAbilities(projectPath: string): Promise<AbilityEntry[]> {
  const sections = await loadPbsFile(projectPath, "abilities.txt");
  return sections.map((sec) => ({
    id: sec.header,
    name: fieldOr(sec.fields, "Name", sec.header),
    description: fieldOr(sec.fields, "Description", ""),
    flags: fieldList(sec.fields, "Flags"),
  }));
}

/** Load items.txt → ItemEntry[] */
export async function loadItems(projectPath: string): Promise<ItemEntry[]> {
  const sections = await loadPbsFile(projectPath, "items.txt");
  return sections.map((sec) => {
    const price = parseIntOr(fieldOr(sec.fields, "Price", "0"), 0);
    const sellRaw = field(sec.fields, "SellPrice");
    const bpRaw = field(sec.fields, "BPPrice");
    const consumableRaw = field(sec.fields, "Consumable");
    return {
      id: sec.header,
      name: fieldOr(sec.fields, "Name", sec.header),
      namePlural: fieldOr(sec.fields, "NamePlural", fieldOr(sec.fields, "Name", sec.header)),
      pocket: parseIntOr(fieldOr(sec.fields, "Pocket", "1"), 1),
      price,
      sellPrice: parseOptionalInt(sellRaw),
      bpPrice: parseOptionalInt(bpRaw),
      fieldUse: field(sec.fields, "FieldUse") || undefined,
      battleUse: field(sec.fields, "BattleUse") || undefined,
      consumable: consumableRaw ? consumableRaw.toLowerCase() !== "false" : undefined,
      move: field(sec.fields, "Move") || undefined,
      description: fieldOr(sec.fields, "Description", ""),
      flags: fieldList(sec.fields, "Flags"),
    };
  });
}

/** Load types.txt → TypeEntry[] */
export async function loadTypes(projectPath: string): Promise<TypeEntry[]> {
  const sections = await loadPbsFile(projectPath, "types.txt");
  return sections.map((sec) => ({
    id: sec.header,
    name: fieldOr(sec.fields, "Name", sec.header),
    iconPosition: parseIntOr(fieldOr(sec.fields, "IconPosition", "0"), 0),
    isSpecial: fieldBool(sec.fields, "IsSpecialType"),
    isPseudoType: fieldBool(sec.fields, "IsPseudoType") || undefined,
    weaknesses: fieldList(sec.fields, "Weaknesses"),
    resistances: fieldList(sec.fields, "Resistances"),
    immunities: fieldList(sec.fields, "Immunities"),
    flags: fieldList(sec.fields, "Flags").length ? fieldList(sec.fields, "Flags") : undefined,
    color: TYPE_COLORS[sec.header] ?? "#888888",
  }));
}

/** Load trainers.txt + trainer_types.txt → { trainers, trainerTypes } */
export async function loadTrainers(projectPath: string): Promise<{
  trainers: TrainerEntry[];
  trainerTypes: TrainerTypeEntry[];
}> {
  const [trainerSections, typeSections] = await Promise.all([
    loadPbsFile(projectPath, "trainers.txt"),
    loadPbsFile(projectPath, "trainer_types.txt"),
  ]);

  const trainerTypes: TrainerTypeEntry[] = typeSections.map((sec) => ({
    id: sec.header,
    name: fieldOr(sec.fields, "Name", sec.header),
    gender: fieldOr(sec.fields, "Gender", "Unknown"),
    baseMoney: fieldNum(sec.fields, "BaseMoney", 30),
    skillLevel: fieldNum(sec.fields, "SkillLevel", 2),
    battleBGM: field(sec.fields, "BattleBGM") || undefined,
    victoryBGM: field(sec.fields, "VictoryBGM") || field(sec.fields, "VictorySE") || undefined,
    introBGM: field(sec.fields, "IntroBGM") || field(sec.fields, "IntroSE") || undefined,
    maxSize: parseOptionalInt(field(sec.fields, "MaxSize")),
    pokeBall: field(sec.fields, "PokeBall") || undefined,
    flags: fieldList(sec.fields, "Flags").length ? fieldList(sec.fields, "Flags") : undefined,
  }));

  const trainers: TrainerEntry[] = trainerSections.map((sec) => {
    const { type, name, version } = parseTrainerHeader(sec.header);
    return {
      id: sec.header,
      trainerType: type,
      name,
      version,
      loseText: fieldOr(sec.fields, "LoseText", "..."),
      items: fieldList(sec.fields, "Items"),
      team: parseTrainerTeam(sec.fields),
      extraFields: (() => {
        const trainerKeys = new Set(["LoseText", "Items", "DoubleBattle", "AILevel", "BattlerAlly"]);
        const extras: PbsField[] = [];
        let hasStartedTeam = false;
        for (const field of sec.fields) {
          if (field.key === "Pokemon") { hasStartedTeam = true; continue; }
          if (field.key === "LoseText" || field.key === "Items") continue;
          if (trainerKeys.has(field.key) || !hasStartedTeam) extras.push({ key: field.key, value: field.value });
        }
        return extras.length ? extras : undefined;
      })(),
    };
  });

  return { trainers, trainerTypes };
}

/** Load encounters.txt using raw parser → EncounterEntry[] */
export async function loadEncounters(
  projectPath: string,
  mapNames: Map<number, string>
): Promise<EncounterEntry[]> {
  const raw = await readRawPbsFile(projectPath, "encounters.txt");
  const entries = parseEncountersRaw(raw);
  for (const e of entries) {
    const name = mapNames.get(e.mapId);
    if (name) e.mapName = name;
  }
  return entries;
}

/** Load map_metadata.txt → MapMetaEntry[] */
export async function loadMapMeta(
  projectPath: string,
  mapNames: Map<number, string>
): Promise<MapMetaEntry[]> {
  const sections = await loadPbsFile(projectPath, "map_metadata.txt");
  return sections.map((sec) => {
    const mapId = parseIntOr(sec.header, 0);

    // MapPosition = regionMapIndex,x,y  (3 values)
    const posRaw = field(sec.fields, "MapPosition");
    const posParts = posRaw ? posRaw.split(",").map((s) => parseIntOr(s.trim(), 0)) : null;
    const mapRegion = posParts && posParts.length >= 3 ? posParts[0] : undefined;
    const mapPos: [number, number] | undefined =
      posParts && posParts.length >= 3 ? [posParts[1], posParts[2]] : undefined;

    const sizeRaw = field(sec.fields, "MapSize");
    const sizeParts = sizeRaw ? sizeRaw.split(",").map((s) => parseIntOr(s.trim(), 0)) : null;
    const mapSize: [number, number] | undefined =
      sizeParts && sizeParts.length >= 2 ? [sizeParts[0], sizeParts[1]] : undefined;

    const battleback = field(sec.fields, "BattleBack");

    // HealingSpot = mapId,x,y
    const healRaw = field(sec.fields, "HealingSpot");
    const healParts = healRaw ? healRaw.split(",").map((s) => parseIntOr(s.trim(), 0)) : null;
    const healingSpot: [number, number, number] | undefined =
      healParts && healParts.length >= 3 ? [healParts[0], healParts[1], healParts[2]] : undefined;

    // Weather = type,chance  or just type
    const weatherRaw = field(sec.fields, "Weather");
    const weatherParts = weatherRaw ? weatherRaw.split(",") : [];

    // Flags
    const mapFlags = fieldList(sec.fields, "Flags");

    return {
      mapId,
      mapName: field(sec.fields, "Name") || mapNames.get(mapId) || `Map ${mapId}`,
      outdoor: fieldBool(sec.fields, "Outdoor"),
      showArea: fieldBool(sec.fields, "ShowArea"),
      canBicycle: fieldBool(sec.fields, "Bicycle"),
      bicycleAlways: fieldBool(sec.fields, "BicycleAlways") || undefined,
      bicycleBridge: fieldBool(sec.fields, "BicycleBridge") || undefined,
      canFly: fieldBool(sec.fields, "Fly"),
      diveMap: parseOptionalInt(field(sec.fields, "DiveMap")),
      healingSpot,
      weather: weatherParts[0] || undefined,
      weatherChance: parseOptionalInt(weatherParts[1] ?? ""),
      environment: field(sec.fields, "Environment") || undefined,
      mapRegion,
      mapPosition: mapPos,
      mapSize,
      battleBacks: battleback ? { ground: battleback } : undefined,
      defaultFlyTo: parseOptionalInt(field(sec.fields, "DefaultFlyTo")),
      parent: parseOptionalInt(field(sec.fields, "Parent")),
      safariMap: fieldBool(sec.fields, "SafariMap") || undefined,
      safariBattle: fieldBool(sec.fields, "SafariBattle") || undefined,
      snapEdges: fieldBool(sec.fields, "SnapEdges") || undefined,
      stillReflections: fieldBool(sec.fields, "StillReflections") || undefined,
      dungeon: fieldBool(sec.fields, "Dungeon") || undefined,
      darkMap: fieldBool(sec.fields, "DarkMap") || undefined,
      mapFlags: mapFlags.length ? mapFlags : undefined,
    };
  });
}

/**
 * Load metadata.txt → MetadataEntry
 * PE v21.1:
 *   [0] — global settings
 *   [1], [2], ... — player character definitions
 */
export async function loadMetadata(projectPath: string): Promise<MetadataEntry> {
  const sections = await loadPbsFile(projectPath, "metadata.txt");

  const globalSec = sections.find((s) => s.header === "0") ?? sections[0];
  const charSections = sections.filter((s) => s.header !== "0" && /^\d+$/.test(s.header));

  const empty: MetadataEntry = {
    startingMap: 1, startingX: 0, startingY: 0, startingDirection: "Down",
    playerChars: [], storageCreator: "", regionMaps: [],
  };
  if (!globalSec) return empty;

  // Home = mapId,x,y[,direction]
  const homeRaw = field(globalSec.fields, "Home");
  const homeParts = homeRaw ? homeRaw.split(",").map((s) => s.trim()) : [];

  // Player characters
  const playerChars: PlayerChar[] = charSections.map((s) => {
    const homeCharRaw = field(s.fields, "Home");
    const homeCharParts = homeCharRaw ? homeCharRaw.split(",").map((p) => p.trim()) : [];
    return {
      trainerType: field(s.fields, "TrainerType"),
      walkCharset: field(s.fields, "WalkCharset"),
      runCharset: field(s.fields, "RunCharset") || undefined,
      cycleCharset: field(s.fields, "CycleCharset") || undefined,
      surfCharset: field(s.fields, "SurfCharset") || undefined,
      diveCharset: field(s.fields, "DiveCharset") || undefined,
      fishCharset: field(s.fields, "FishCharset") || undefined,
      surfFishCharset: field(s.fields, "SurfFishCharset") || undefined,
      home: homeCharParts.length >= 3
        ? [parseIntOr(homeCharParts[0], 1), parseIntOr(homeCharParts[1], 0), parseIntOr(homeCharParts[2], 0), homeCharParts[3] ?? "Down"]
        : undefined,
    };
  });

  // StartItemStorage = ITEM1,ITEM2,...
  const startItems = fieldList(globalSec.fields, "StartItemStorage");

  return {
    startingMap: parseIntOr(homeParts[0] ?? "1", 1),
    startingX: parseIntOr(homeParts[1] ?? "0", 0),
    startingY: parseIntOr(homeParts[2] ?? "0", 0),
    startingDirection: homeParts[3] ?? "Down",
    startMoney: parseOptionalInt(field(globalSec.fields, "StartMoney")),
    startItemStorage: startItems.length ? startItems : undefined,
    storageCreator: field(globalSec.fields, "StorageCreator"),
    regionMaps: fieldList(globalSec.fields, "RegionMap"),
    townMapBitmap: field(globalSec.fields, "TownMapBitmap") || undefined,
    wildBattleBGM: field(globalSec.fields, "WildBattleBGM") || undefined,
    trainerBattleBGM: field(globalSec.fields, "TrainerBattleBGM") || undefined,
    wildVictoryBGM: field(globalSec.fields, "WildVictoryBGM") || undefined,
    trainerVictoryBGM: field(globalSec.fields, "TrainerVictoryBGM") || undefined,
    wildCaptureME: field(globalSec.fields, "WildCaptureME") || undefined,
    surfBGM: field(globalSec.fields, "SurfBGM") || undefined,
    bicycleBGM: field(globalSec.fields, "BicycleBGM") || undefined,
    playerChars,
  };
}
