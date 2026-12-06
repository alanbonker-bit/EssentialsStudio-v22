import { useMemo, useState } from "react";

type GeneratorId = "trainer" | "rules" | "wild" | "berry";

const GENERATORS: { id: GeneratorId; title: string; description: string }[] = [
  { id: "trainer", title: "Trainer Battle", description: "Start a battle against a PBS trainer." },
  { id: "rules", title: "Battle Rules", description: "Set rules that affect the next battle." },
  { id: "wild", title: "Wild Battle", description: "Start a battle against wild Pokémon." },
  { id: "berry", title: "Berry Picking", description: "Pick a berry from an event." },
];

const BATTLE_RULES = [
  { value: "canLose", label: "Can Lose", group: "Battle outcome" },
  { value: "cannotLose", label: "Cannot Lose", group: "Battle outcome" },
  { value: "canRun", label: "Can Run", group: "Escape" },
  { value: "cannotRun", label: "Cannot Run", group: "Escape" },
  { value: "single", label: "Single battle", group: "Battle size" },
  { value: "double", label: "Double battle", group: "Battle size" },
  { value: "triple", label: "Triple battle", group: "Battle size" },
  { value: "1v2", label: "1 vs 2", group: "Battle size" },
  { value: "2v1", label: "2 vs 1", group: "Battle size" },
  { value: "1v3", label: "1 vs 3", group: "Battle size" },
  { value: "3v1", label: "3 vs 1", group: "Battle size" },
  { value: "roamerFlees", label: "Roamer Flees", group: "Other" },
  { value: "noExp", label: "No EXP", group: "Other" },
  { value: "noMoney", label: "No Money", group: "Other" },
  { value: "switchStyle", label: "Switch Style", group: "Other" },
  { value: "setStyle", label: "Set Style", group: "Other" },
  { value: "anims", label: "Battle Animations", group: "Other" },
  { value: "noAnims", label: "No Battle Animations", group: "Other" },
  { value: "surprise", label: "Surprise Battle", group: "Other" },
  { value: "nopartner", label: "No Partner", group: "Other" },
];

interface Props {
  onBack: () => void;
  onInsert: (code: string) => void;
  canInsert: boolean;
}

function rubyString(value: string): string {
  return JSON.stringify(value);
}

function rubySymbol(value: string): string {
  return ":" + value.trim().replace(/^:/, "").toUpperCase();
}

export function ScriptGeneratorPanel({ onBack, onInsert, canInsert }: Props) {
  const [generator, setGenerator] = useState<GeneratorId>("trainer");
  const [trainerType, setTrainerType] = useState("YOUNGSTER");
  const [trainerName, setTrainerName] = useState("Ben");
  const [trainerVersion, setTrainerVersion] = useState("0");
  const [trainerCanLose, setTrainerCanLose] = useState(false);
  const [trainerCannotRun, setTrainerCannotRun] = useState(false);
  const [trainerBattleSize, setTrainerBattleSize] = useState("");
  const [battleRule, setBattleRule] = useState("canLose");
  const [outcomeVariable, setOutcomeVariable] = useState("1");
  const [wildSpecies, setWildSpecies] = useState("PIKACHU");
  const [wildLevel, setWildLevel] = useState("5");
  const [berry, setBerry] = useState("ORANBERRY");
  const [berryQuantity, setBerryQuantity] = useState("1");
  const [copyStatus, setCopyStatus] = useState("");

  const trainerError = useMemo(() => {
    if (!/^[A-Z0-9_]+$/.test(trainerType.trim().replace(/^:/, "").toUpperCase())) return "Enter a valid trainer type ID.";
    if (!trainerName.trim()) return "Enter the trainer name used in the PBS entry.";
    if (!/^\\d+$/.test(trainerVersion) || Number(trainerVersion) < 0) return "Trainer version must be a non-negative whole number.";
    return "";
  }, [trainerType, trainerName, trainerVersion]);

  const trainerRuleLines = [
    ...(trainerCanLose ? ['setBattleRule("canLose")'] : []),
    ...(trainerCannotRun ? ['setBattleRule("cannotRun")'] : []),
    ...(trainerBattleSize ? [`setBattleRule(${rubyString(trainerBattleSize)})`] : []),
  ];
  const trainerCall = `TrainerBattle.start(${rubySymbol(trainerType)}, ${rubyString(trainerName.trim())}, ${Number(trainerVersion)})`;
  const trainerCombined = [...trainerRuleLines, trainerCall].join("\\n");

  const selectedRule = BATTLE_RULES.find((rule) => rule.value === battleRule);
  const battleRuleCode = battleRule === "outcomeVar"
    ? `setBattleRule("outcomeVar", ${Number(outcomeVariable) || 1})`
    : `setBattleRule(${rubyString(battleRule)})`;

  const wildError = !/^[A-Z0-9_]+$/.test(wildSpecies.trim().replace(/^:/, "").toUpperCase())
    ? "Enter a valid Pokémon species ID."
    : !/^\\d+$/.test(wildLevel) || Number(wildLevel) < 1 || Number(wildLevel) > 100
      ? "Level must be a whole number from 1 to 100."
      : "";
  const wildCode = `WildBattle.start(${rubySymbol(wildSpecies)}, ${Number(wildLevel) || 1})`;

  const berryError = !/^[A-Z0-9_]+$/.test(berry.trim().replace(/^:/, "").toUpperCase())
    ? "Enter a valid berry item ID."
    : !/^\\d+$/.test(berryQuantity) || Number(berryQuantity) < 1
      ? "Quantity must be a positive whole number."
      : "";
  const berryCode = `pbPickBerry(${rubySymbol(berry)}, ${Number(berryQuantity) || 1})`;

  const currentCode = generator === "trainer" ? trainerCombined
    : generator === "rules" ? battleRuleCode
    : generator === "wild" ? wildCode
    : berryCode;
  const currentError = generator === "trainer" ? trainerError : generator === "wild" ? wildError : generator === "berry" ? berryError : "";

  const copy = async (code: string, label: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopyStatus(label + " copied");
    } catch {
      setCopyStatus("Clipboard unavailable. Select the preview and copy it manually.");
    }
  };

  return (
    <div className="script-generator-panel">
      <div className="script-list-header">
        <button className="snippet-back-btn" onClick={onBack}>‹ Scripts</button>
        <span>Script Generator</span>
      </div>
      <div className="script-generator-body">
        <div className="script-generator-nav">
          {GENERATORS.map((item) => (
            <button key={item.id} className={`script-generator-nav-item${generator === item.id ? " selected" : ""}`} onClick={() => { setGenerator(item.id); setCopyStatus(""); }}>
              <span>{item.title}</span>
              <small>{item.description}</small>
            </button>
          ))}
        </div>
        <div className="script-generator-form">
          {generator === "trainer" && (
            <>
              <div className="generator-heading">Trainer Battle</div>
              <p className="generator-description">Build a v22 TrainerBattle.start call. Trainer type and name must match your Trainers PBS data.</p>
              <label>Trainer type ID<input value={trainerType} onChange={(e) => setTrainerType(e.target.value)} placeholder="YOUNGSTER" /></label>
              <label>Trainer name<input value={trainerName} onChange={(e) => setTrainerName(e.target.value)} placeholder="Ben" /></label>
              <label>Trainer version<input type="number" min="0" step="1" value={trainerVersion} onChange={(e) => setTrainerVersion(e.target.value)} /></label>
              <div className="generator-field-group">
                <div className="generator-field-title">Battle properties (separate entries)</div>
                <label className="generator-check"><input type="checkbox" checked={trainerCanLose} onChange={(e) => setTrainerCanLose(e.target.checked)} /> Can Lose</label>
                <label className="generator-check"><input type="checkbox" checked={trainerCannotRun} onChange={(e) => setTrainerCannotRun(e.target.checked)} /> Cannot Run</label>
                <label>Battle size
                  <select value={trainerBattleSize} onChange={(e) => setTrainerBattleSize(e.target.value)}>
                    <option value="">Default</option><option value="single">Single</option><option value="double">Double</option><option value="triple">Triple</option><option value="1v2">1 vs 2</option><option value="2v1">2 vs 1</option><option value="1v3">1 vs 3</option><option value="3v1">3 vs 1</option>
                  </select>
                </label>
              </div>
              {trainerError && <p className="generator-error">{trainerError}</p>}
              <div className="generator-preview-block">
                <div className="generator-preview-title">Battle rules — separate event script</div>
                <pre>{trainerRuleLines.length ? trainerRuleLines.join("\\n") : "# No additional battle rules selected"}</pre>
                <button onClick={() => void copy(trainerRuleLines.join("\\n"), "Battle rules")} disabled={!trainerRuleLines.length}>Copy rules</button>
              </div>
              <div className="generator-preview-block">
                <div className="generator-preview-title">Trainer battle — event script</div>
                <pre>{trainerCall}</pre>
                <button onClick={() => void copy(trainerCall, "Trainer battle")} disabled={!!trainerError}>Copy trainer call</button>
              </div>
              <button className="generator-insert-btn" onClick={() => onInsert(trainerCombined)} disabled={!canInsert || !!trainerError}>Insert both entries at cursor</button>
              <p className="generator-footnote">The rule calls are kept separate from the trainer battle call. Insert both together or copy each entry for separate event Script commands.</p>
            </>
          )}
          {generator === "rules" && (
            <>
              <div className="generator-heading">Battle Rules</div>
              <p className="generator-description">A battle rule affects the next battle only. Add this as a separate Script event command before starting the battle.</p>
              <label>Rule
                <select value={battleRule} onChange={(e) => setBattleRule(e.target.value)}>
                  {["Battle outcome", "Escape", "Battle size", "Other"].map((group) => (
                    <optgroup key={group} label={group}>
                      {BATTLE_RULES.filter((rule) => rule.group === group).map((rule) => <option key={rule.value} value={rule.value}>{rule.label}</option>)}
                    </optgroup>
                  ))}
                  <option value="outcomeVar">Store battle outcome in a variable</option>
                </select>
              </label>
              {battleRule === "outcomeVar" && <label>Game variable ID<input type="number" min="1" step="1" value={outcomeVariable} onChange={(e) => setOutcomeVariable(e.target.value)} /></label>}
              <div className="generator-preview-block">
                <div className="generator-preview-title">Generated Ruby</div>
                <pre>{battleRuleCode}</pre>
                <button onClick={() => void copy(battleRuleCode, "Battle rule")}>Copy</button>
              </div>
              <button className="generator-insert-btn" onClick={() => onInsert(battleRuleCode)} disabled={!canInsert}>Insert at cursor</button>
              <p className="generator-footnote">Battle rules are separate from Trainer Battle and Wild Battle commands. Parameterized rules such as outcome variables need an additional value.</p>
            </>
          )}
          {generator === "wild" && (
            <>
              <div className="generator-heading">Wild Battle</div>
              <p className="generator-description">Generate a Pokémon Essentials v22 WildBattle.start call.</p>
              <label>Pokémon species ID<input value={wildSpecies} onChange={(e) => setWildSpecies(e.target.value)} placeholder="PIKACHU" /></label>
              <label>Level<input type="number" min="1" max="100" step="1" value={wildLevel} onChange={(e) => setWildLevel(e.target.value)} /></label>
              {wildError && <p className="generator-error">{wildError}</p>}
              <div className="generator-preview-block"><div className="generator-preview-title">Generated Ruby</div><pre>{wildCode}</pre><button onClick={() => void copy(wildCode, "Wild battle")} disabled={!!wildError}>Copy</button></div>
              <button className="generator-insert-btn" onClick={() => onInsert(wildCode)} disabled={!canInsert || !!wildError}>Insert at cursor</button>
            </>
          )}
          {generator === "berry" && (
            <>
              <div className="generator-heading">Berry Picking</div>
              <p className="generator-description">Generate a call to pick a berry from a berry plant event.</p>
              <label>Berry item ID<input value={berry} onChange={(e) => setBerry(e.target.value)} placeholder="ORANBERRY" /></label>
              <label>Quantity<input type="number" min="1" step="1" value={berryQuantity} onChange={(e) => setBerryQuantity(e.target.value)} /></label>
              {berryError && <p className="generator-error">{berryError}</p>}
              <div className="generator-preview-block"><div className="generator-preview-title">Generated Ruby</div><pre>{berryCode}</pre><button onClick={() => void copy(berryCode, "Berry command")} disabled={!!berryError}>Copy</button></div>
              <button className="generator-insert-btn" onClick={() => onInsert(berryCode)} disabled={!canInsert || !!berryError}>Insert at cursor</button>
              <p className="generator-footnote">Use this in the appropriate berry plant event. The event itself still needs the correct berry plant setup.</p>
            </>
          )}
          {copyStatus && <div className="generator-copy-status">{copyStatus}</div>}
          {!canInsert && <div className="generator-insert-hint">Select a script before inserting generated code.</div>}
        </div>
      </div>
    </div>
  );
}
