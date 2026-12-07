import { useMemo, useState } from "react";

type Category = "text" | "rules" | "trainer" | "wild" | "conditions" | "pokemon" | "items" | "shops" | "player" | "world";
type Output = { label: string; code: string; insertCode?: string; valid: boolean };
type Rule = { key: string; label: string; group: string; value?: "text" | "number" | "symbol" };
interface Props { onBack: () => void; onInsert: (code: string) => void; canInsert: boolean; }

const CATEGORIES: { id: Category; title: string; group: string }[] = [
  { id: "text", title: "Text Generator", group: "Text & Dialogue" },
  { id: "rules", title: "Battle Rules", group: "Battle" },
  { id: "trainer", title: "Trainer Battle", group: "Battle" },
  { id: "wild", title: "Wild Battles", group: "Battle" },
  { id: "conditions", title: "Conditional Branches", group: "Conditions & Logic" },
  { id: "pokemon", title: "Pokémon & Party", group: "Pokémon & Party" },
  { id: "items", title: "Items & Rewards", group: "Items & Economy" },
  { id: "shops", title: "PokéMart & PokéCenter", group: "Shops & Centers" },
  { id: "player", title: "Player & Naming", group: "Player & World" },
  { id: "world", title: "World & Screen Effects", group: "Player & World" },
];

const RULES: Rule[] = [
  ...["single","1v1","1v2","2v1","1v3","3v1","double","2v2","2v3","3v2","triple","3v3"].map(key => ({ key, label: key === "single" ? "Single battle" : key === "double" ? "Double battle" : key === "triple" ? "Triple battle" : key.replace("v", " vs "), group: "Battle format" })),
  { key: "backdrop", label: "Battle backdrop", group: "Battle visuals", value: "text" },
  { key: "battleback", label: "Battle background", group: "Battle visuals", value: "text" },
  { key: "base", label: "Battle base", group: "Battle visuals", value: "text" },
  { key: "anims", label: "Enable battle animations", group: "Battle visuals" },
  { key: "noanims", label: "Disable battle animations", group: "Battle visuals" },
  { key: "environment", label: "Battle environment", group: "Environment", value: "symbol" },
  { key: "weather", label: "Starting weather", group: "Environment", value: "symbol" },
  { key: "terrain", label: "Starting terrain", group: "Environment", value: "symbol" },
  { key: "canrun", label: "Allow running", group: "Player options" },
  { key: "cannotrun", label: "Prevent running", group: "Player options" },
  { key: "canswitch", label: "Allow switching", group: "Player options" },
  { key: "cannotswitch", label: "Prevent switching", group: "Player options" },
  { key: "switchstyle", label: "Allow battle style choice", group: "Player options" },
  { key: "setstyle", label: "Force Set battle style", group: "Player options" },
  { key: "disablebag", label: "Disable Bag", group: "Player options" },
  { key: "disablepokeballs", label: "Disable Poké Balls", group: "Player options" },
  { key: "autobattle", label: "Enable Auto-Battle", group: "Player options" },
  { key: "nopartner", label: "Disallow partner trainer", group: "Player options" },
  { key: "roamerflees", label: "Roaming Pokémon can flee", group: "Special conditions" },
  { key: "certaincapture", label: "Guarantee capture", group: "Special conditions" },
  { key: "forcecatchintoparty", label: "Force caught Pokémon into party", group: "Special conditions" },
  { key: "canlose", label: "Allow player to lose", group: "Special conditions" },
  { key: "cannotlose", label: "Do not allow player to lose", group: "Special conditions" },
  { key: "outcome", label: "Store outcome in game variable", group: "Special conditions", value: "number" },
  { key: "noexp", label: "Disable EXP gain", group: "Special conditions" },
  { key: "nomoney", label: "Disable money gain", group: "Special conditions" },
];
const TRAINER_RULE_KEYS = ["canlose","cannotlose","canrun","cannotrun","canswitch","cannotswitch","disablebag","disablepokeballs","autobattle","nopartner","noexp","nomoney","roamerflees","anims","noanims","certaincapture","forcecatchintoparty","backdrop","battleback","base","environment","weather","terrain","outcome"];
const WILD_RULE_KEYS = TRAINER_RULE_KEYS.filter(k => k !== "switchstyle" && k !== "setstyle");
const EXCLUSIVE = [
  ["single","1v1","1v2","2v1","1v3","3v1","double","2v2","2v3","3v2","triple","3v3"],
  ["anims","noanims"],["canrun","cannotrun"],["canswitch","cannotswitch"],["switchstyle","setstyle"],["canlose","cannotlose"],
];
const CANONICAL: Record<string,string> = {
  canlose:"canLose", cannotlose:"cannotLose", canrun:"canRun", cannotrun:"cannotRun",
  canswitch:"canSwitch", cannotswitch:"cannotSwitch", switchstyle:"switchStyle", setstyle:"setStyle",
  disablebag:"disableBag", disablepokeballs:"disablePokeBalls", autobattle:"autoBattle", nopartner:"noPartner",
  roamerflees:"roamerFlees", certaincapture:"certainCapture", forcecatchintoparty:"forceCatchIntoParty",
  noexp:"noExp", nomoney:"noMoney", noanims:"noAnims",
};
const BATTLEBACKS = ["cave1","cave2","cave3","champion1","champion2","city","city_eve","city_night","distortion","elite1","elite2","elite3","elite4","elite5","elite6","elite7","elite8","field","field_eve","field_night","forest","forest_eve","forest_night","indoor1","indoor2","indoor3","rocky","rocky_eve","rocky_night","snow","snow_eve","snow_night","underwater","water","water_eve","water_night"];
const PRESETS: Record<string,string[]> = {
  backdrop:BATTLEBACKS, battleback:BATTLEBACKS, base:BATTLEBACKS,
  environment:["None","Grass","TallGrass","MovingWater","StillWater","Puddle","Underwater","Cave","Rock","Sand","Forest","ForestGrass","Snow","Ice","Volcano","Graveyard","Sky","Space","UltraSpace"],
  weather:["None","Rain","HeavyRain","Sun","HarshSun","Sandstorm","Hail","Snowstorm","StrongWinds","ShadowSky"],
  terrain:["None","Electric","Grassy","Misty","Psychic"],
};

const INITIAL: Record<string,string> = {
  text:"Hello, there!", trainerType:"YOUNGSTER", trainerName:"Joey", trainerVersion:"",
  wildFormat:"1", wildSpecies1:"PIKACHU", wildLevel1:"5", wildSpecies2:"EEVEE", wildLevel2:"5", wildSpecies3:"BULBASAUR", wildLevel3:"5",
  conditionType:"switch", conditionSwitch:"1", conditionVariable:"1", conditionVariableOperator:">=", conditionVariableValue:"5", conditionMoney:"500", conditionItem:"POTION", conditionItemQty:"1",
  pokemonTool:"give", givePokemonSpecies:"PIKACHU", givePokemonLevel:"5", givePokemonMethod:"pbAddPokemon",
  foreignPokemonSpecies:"PIKACHU", foreignPokemonLevel:"5", foreignPokemonOT:"Trainer", foreignPokemonNickname:"", foreignPokemonGender:"0",
  eggPokemonSpecies:"PIKACHU", customPokemonSpecies:"PIKACHU", customPokemonLevel:"5", customPokemonNickname:"", customPokemonShiny:"", customPokemonNature:"", customPokemonGender:"0", customPokemonAbility:"", customPokemonItem:"", customPokemonMoves:"",
  tradeRequiredSpecies:"PIDGEY", tradeReceivedSpecies:"BELLSPROUT", tradeNickname:"Bellsprout", tradeTrainerName:"NPC", tradeTrainerGender:"0", tradeLevelMode:"same", tradeFixedLevel:"5", tradePartyVariable:"1", tradeNameVariable:"2",
  partyHasSpecies:"PIKACHU", partyChooseMethod:"pbChooseNonEggPokemon", partyChooseIndexVar:"1", partyChooseNameVar:"2", removePartyIndex:"0", pokemonInfoIndexVar:"1", pokemonInfoNameVar:"2", pokemonInfoProperty:"name", storageBoxIndex:"0", storageSlotIndex:"0",
  dexAccessAction:"check", dexSpecies:"PIKACHU", dexSpeciesAction:"register", dexGender:"0", dexForm:"0", dexShiny:"false", dexStatType:"seen_count", dexStatSpecies:"PIKACHU", dexStatRegion:"-1", dexStatVariable:"10", regionalDexAction:"number", regionalDexRegion:"0", regionalDexSpecies:"PIKACHU", regionalDexVariable:"10",
  giveItemMethod:"npc", giveItemId:"POTION", giveItemQty:"1", removeItemId:"POTION", removeItemQty:"1", checkItemId:"POTION", checkItemQty:"1", giveMoneyAmount:"500", takeMoneyAmount:"500", checkMoneyAmount:"500",
  martStock:"POKEBALL, POTION, ANTIDOTE", martSpeech:"", bpStock:"PROTEIN, IRON, HPUP", bpSpeech:"",
  namePrompt:"What should it be called?", nameDefault:"", nameMin:"0", nameMax:"12", nameVariable:"20", playerNamePrompt:"What is your name?", playerNameMin:"1", playerNameMax:"12",
  playerAction:"money_add", playerValue:"500", playerText:"Hero", playerCharacter:"1",
  worldWeather:"Rain", worldWeatherPower:"9", worldWeatherDuration:"0", screenEffect:"flash", screenRed:"255", screenGreen:"255", screenBlue:"255", screenAlpha:"255", screenFrames:"20",
  customIV_HP:"",customIV_ATTACK:"",customIV_DEFENSE:"",customIV_SPECIAL_ATTACK:"",customIV_SPECIAL_DEFENSE:"",customIV_SPEED:"",
  customEV_HP:"",customEV_ATTACK:"",customEV_DEFENSE:"",customEV_SPECIAL_ATTACK:"",customEV_SPECIAL_DEFENSE:"",customEV_SPEED:"",
};
const VALID_ID = /^[A-Z][A-Z0-9_]*$/;
const rubyString = (v:string) => JSON.stringify(v);
const cleanId = (v:string) => v.trim().toUpperCase();
const intValue = (v:string,min:number,max?:number) => (min < 0 ? /^-?\d+$/.test(v.trim()) : /^\d+$/.test(v.trim())) && Number.isSafeInteger(Number(v)) && Number(v)>=min && (max===undefined || Number(v)<=max) ? Number(v) : null;
const ruleValueKeys = new Set(["backdrop","battleback","base","environment","weather","terrain","outcome"]);

export function ScriptGeneratorPanel({ onBack, onInsert, canInsert }: Props) {
  const [category,setCategory] = useState<Category>("text");
  const [values,setValues] = useState<Record<string,string>>(INITIAL);
  const [flags,setFlags] = useState<Record<string,boolean>>({ conditionElse:false, trainerUseRules:false, wildUseRules:false });
  const [copyStatus,setCopyStatus] = useState("");
  const set = (key:string,value:string) => setValues(prev=>({...prev,[key]:value}));
  const toggle = (key:string,checked:boolean) => {
    setFlags(prev=>{
      const next={...prev,[key]:checked};
      if(checked) {
        const match=key.match(/^(rules|trainer|wild)_(.+)$/);
        if(match) {
          const rule=match[2];
          const group=EXCLUSIVE.find(keys=>keys.includes(rule));
          if(group) group.filter(other=>other!==rule).forEach(other=>{next[match[1]+"_"+other]=false;});
        }
      }
      return next;
    });
  };
  const field = (label:string,key:string,placeholder="",type: "text" | "number" = "text",min?:number,max?:number) => (
    <label className="generator-tool-field"><span>{label}</span><input type={type} value={values[key]??""} placeholder={placeholder} min={min} max={max} onChange={e=>set(key,e.target.value)}/></label>
  );
  const selectField = (label:string,key:string,options:{value:string;label:string}[]) => (
    <label className="generator-tool-field"><span>{label}</span><select value={values[key]??""} onChange={e=>set(key,e.target.value)}>{options.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select></label>
  );
  const textArea = (label:string,key:string,placeholder="") => (
    <label className="generator-tool-field"><span>{label}</span><textarea rows={3} value={values[key]??""} placeholder={placeholder} onChange={e=>set(key,e.target.value)}/></label>
  );
  const checkField = (label:string,key:string) => (
    <label className="generator-tool-check"><input type="checkbox" checked={!!flags[key]} onChange={e=>toggle(key,e.target.checked)}/><span>{label}</span></label>
  );
  const ruleSpecs = (mode:"rules"|"trainer"|"wild") => {
    const allowed = mode==="rules" ? null : new Set(mode==="trainer" ? TRAINER_RULE_KEYS : WILD_RULE_KEYS);
    return RULES.filter(r=>!allowed || allowed.has(r.key));
  };
  const buildRules = (mode:"rules"|"trainer"|"wild") => {
    const prefix=mode+"_";
    const selected = ruleSpecs(mode).filter(r=>flags[prefix+r.key]);
    const lines = selected.map(r=>{
      let arg="";
      if(ruleValueKeys.has(r.key)) {
        let raw=(values[prefix+r.key]??"").trim(); if(PRESETS[r.key] && raw==="__custom__") raw=(values[prefix+r.key+"_custom"]??"").trim();
        if(!raw) return "";
        if(r.key==="outcome") { const n=intValue(raw,1); if(n===null) return ""; arg=String(n); }
        else if(["environment","weather","terrain"].includes(r.key)) {
          const symbol=raw.replace(/^:/,""); if(!/^[A-Za-z_][A-Za-z0-9_]*$/.test(symbol)) return ""; arg=":"+symbol;
        } else arg=rubyString(raw);
        return 'setBattleRule('+rubyString(CANONICAL[r.key]??r.key)+', '+arg+')';
      }
      return 'setBattleRule('+rubyString(CANONICAL[r.key]??r.key)+')';
    });
    // Do not silently omit a selected rule when its required value is invalid.
    return lines.some(line=>!line) ? null : lines;
  };
  const ruleEditor = (mode:"rules"|"trainer"|"wild") => {
    const specs=ruleSpecs(mode);
    const groups=[...new Set(specs.map(r=>r.group))];
    return <div className="generator-rule-groups">{groups.map(group=><div className="generator-rule-group" key={group}><div className="generator-rule-heading">{group}</div>{specs.filter(r=>r.group===group).map(r=><div className="generator-rule-row" key={r.key}>{checkField(r.label,mode+"_"+r.key)}{r.value && <div className="generator-rule-value">{(r.value==="text" || r.value==="symbol") ? (PRESETS[r.key] ? <><select value={values[mode+"_"+r.key]??""} disabled={!flags[mode+"_"+r.key]} onChange={e=>set(mode+"_"+r.key,e.target.value)}><option value="">Choose value…</option>{PRESETS[r.key].map(v=><option key={v} value={v}>{v}</option>)}<option value="__custom__">Custom value…</option></select>{values[mode+"_"+r.key]==="__custom__"&&field("Custom value",mode+"_"+r.key+"_custom","Enter custom value")}</> : field("Value",mode+"_"+r.key,"Enter value")) : field(r.value==="number"?"Variable ID":"Value",mode+"_"+r.key,"",r.value==="number"?"number":"text",1)}</div>}</div>)}</div>)}</div>;
  };

  const outputs:Output[] = useMemo(()=>{
    const v=values, f=flags;
    const validId=(key:string)=>VALID_ID.test(cleanId(v[key]??""));
    const rulesOut=(mode:"rules"|"trainer"|"wild")=>buildRules(mode);
    const outputs:Output[]=[];
    if(category==="text") {
      const raw=v.text??"";
      let formatted=raw.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
      if(f.text_bold) formatted="<b>"+formatted+"</b>";
      if(f.text_italic) formatted="<i>"+formatted+"</i>";
      if(f.text_underline) formatted="<u>"+formatted+"</u>";
      if(f.text_strike) formatted="<s>"+formatted+"</s>";
      const color=v.textColor??"";
      if(color) formatted="<c="+color.replace(/^#/,"").toUpperCase()+">"+formatted+"</c>";
      outputs.push({label:"Formatted message text",code:formatted,insertCode:"pbMessage(_INTL("+rubyString(formatted)+"))",valid:!!raw.trim() && (!color || /^[0-9A-F]{6}([0-9A-F]{2})?$/i.test(color.replace(/^#/,"")))});
    } else if(category==="rules") {
      const lines=rulesOut("rules"); const safeLines=lines??[]; outputs.push({label:"Battle Rules entry",code:safeLines.join("\n")||"# Select one or more battle rules above.",valid:lines!==null&&lines.length>0});
    } else if(category==="trainer") {
      const type=cleanId(v.trainerType??"").replace(/[^A-Z0-9_]/g,""),name=v.trainerName??"",version=(v.trainerVersion??"").trim();
      const valid=!!type && !!name.trim() && (!version || intValue(version,0)!==null);
      const args=[":"+ (type||"TRAINER_TYPE"),rubyString(name)];
      if(version) args.push(String(Number(version)));
      const lines=f.trainerUseRules?rulesOut("trainer"):[]; const safeLines=lines??[]; const rulesValid=lines!==null;
      outputs.push({label:"Entry 1 · Battle Rules",code:safeLines.join("\n")||"# Optional. Enable properties above to generate this entry.",valid:rulesValid&&safeLines.length>0});
      outputs.push({label:"Entry 2 · Trainer Battle",code:valid?"TrainerBattle.start("+args.join(", ")+")":"# Enter a trainer type ID and trainer name.",valid:valid&&rulesValid});
    } else if(category==="wild") {
      const count=Number(v.wildFormat??"1"),args:string[]=[]; let valid=[1,2,3].includes(count);
      for(let i=1;i<=count;i++){const species=cleanId(v["wildSpecies"+i]??"");const level=intValue(v["wildLevel"+i]??"",1,100);if(!VALID_ID.test(species)||level===null)valid=false;args.push(":"+(species||"SPECIES"),String(level??"LEVEL"));}
      const lines=f.wildUseRules?rulesOut("wild"):[]; const safeLines=lines??[]; const rulesValid=lines!==null;
      outputs.push({label:"Entry 1 · Battle Rules",code:safeLines.join("\n")||"# Optional. Enable properties above to generate this entry.",valid:rulesValid&&safeLines.length>0});
      outputs.push({label:"Entry 2 · Wild Battle",code:valid?"WildBattle.start("+args.join(", ")+")":"# Enter a valid species ID and level for each wild Pokémon.",valid:valid&&rulesValid});
    } else if(category==="conditions") {
      let condition="",valid=true;
      if(v.conditionType==="switch"){const id=intValue(v.conditionSwitch??"",1);valid=id!==null;condition="$game_switches["+(id??"SWITCH_ID")+"]";}
      else if(v.conditionType==="variable"){const id=intValue(v.conditionVariable??"",1);const value=(v.conditionVariableValue??"").trim();const n=/^-?\d+$/.test(value)?Number(value):NaN;valid=id!==null&&Number.isSafeInteger(n);condition="$game_variables["+(id??"VARIABLE_ID")+"] "+(v.conditionVariableOperator??">=")+" "+(Number.isFinite(n)?n:"VALUE");}
      else if(v.conditionType==="money"){const n=intValue(v.conditionMoney??"",0);valid=n!==null;condition="$player.money >= "+(n??"AMOUNT");}
      else {const item=cleanId(v.conditionItem??"");const qty=intValue(v.conditionItemQty??"",1);valid=VALID_ID.test(item)&&qty!==null;condition="$bag.has?(:"+(item||"ITEM_ID")+", "+(qty??"QUANTITY")+")";}
      const lines=["if "+condition,"  # Commands when the condition is true"];if(f.conditionElse)lines.push("else","  # Commands when the condition is false");lines.push("end");
      outputs.push({label:"Conditional Branch",code:lines.join("\n"),valid});
    } else if(category==="pokemon") {
      const tool=v.pokemonTool??"give";
      if(tool==="give") {const species=cleanId(v.givePokemonSpecies??"");const level=intValue(v.givePokemonLevel??"",1,100);const valid=VALID_ID.test(species)&&level!==null;outputs.push({label:"Give a Pokémon",code:valid?v.givePokemonMethod+"(:"+species+", "+level+")":"# Enter a valid species ID and level.",valid});}
      if(tool==="foreign") {const species=cleanId(v.foreignPokemonSpecies??"");const level=intValue(v.foreignPokemonLevel??"",1,100);const ot=(v.foreignPokemonOT??"").trim();const nick=(v.foreignPokemonNickname??"").trim();const gender=v.foreignPokemonGender??"0";const valid=VALID_ID.test(species)&&level!==null&&!!ot;const args=[":"+(species||"SPECIES"),String(level??"LEVEL"),"_I("+rubyString(ot||"Original Trainer")+")"];if(nick||gender!=="0")args.push(nick?"_I("+rubyString(nick)+")":"nil");if(gender!=="0")args.push(gender);outputs.push({label:"Foreign Pokémon",code:"pbAddForeignPokemon("+args.join(", ")+")",valid});}
      if(tool==="egg") {const species=cleanId(v.eggPokemonSpecies??"");const valid=VALID_ID.test(species);outputs.push({label:"Generate an Egg",code:valid?"pbGenerateEgg(:"+species+")":"# Enter an egg species ID.",valid});}
      if(tool==="custom") {const species=cleanId(v.customPokemonSpecies??"");const level=intValue(v.customPokemonLevel??"",1,100);const nature=cleanId(v.customPokemonNature??""),ability=cleanId(v.customPokemonAbility??""),item=cleanId(v.customPokemonItem??"");const moves=(v.customPokemonMoves??"").trim()?v.customPokemonMoves.split(",").map(cleanId):[];let valid=VALID_ID.test(species)&&level!==null&&[nature,ability,item].every(x=>!x||VALID_ID.test(x))&&moves.length<=4&&moves.every(x=>VALID_ID.test(x));const lines=["pkmn = Pokemon.new(:"+(species||"SPECIES")+", "+(level??"LEVEL")+")"];if((v.customPokemonNickname??"").trim())lines.push("pkmn.name = _I("+rubyString(v.customPokemonNickname.trim())+")");if(v.customPokemonShiny!=="")lines.push("pkmn.shiny = "+v.customPokemonShiny);if(nature)lines.push("pkmn.nature = :"+nature);if(v.customPokemonGender==="male")lines.push("pkmn.makeMale");if(v.customPokemonGender==="female")lines.push("pkmn.makeFemale");if(ability)lines.push("pkmn.ability = :"+ability);if(item)lines.push("pkmn.item = :"+item);moves.forEach(m=>lines.push("pkmn.learn_move(:"+m+")"));let evTotal=0;["HP","ATTACK","DEFENSE","SPECIAL_ATTACK","SPECIAL_DEFENSE","SPEED"].forEach(stat=>{const iv=(v["customIV_"+stat]??"").trim(),ev=(v["customEV_"+stat]??"").trim();if(iv){const n=intValue(iv,0,31);if(n===null)valid=false;else lines.push("pkmn.iv[:"+stat+"] = "+n);}if(ev){const n=intValue(ev,0,252);if(n===null)valid=false;else{evTotal+=n;lines.push("pkmn.ev[:"+stat+"] = "+n);}}});if(evTotal>510)valid=false;if(lines.length>1)lines.push("pkmn.calc_stats");outputs.push({label:"Customized Pokémon",code:valid?lines.join("\n"):"# Check species, level, IDs, moves and IV/EV limits.",valid});}
      if(tool==="trade") {const required=cleanId(v.tradeRequiredSpecies??""),received=cleanId(v.tradeReceivedSpecies??"");const pv=intValue(v.tradePartyVariable??"",1),nv=intValue(v.tradeNameVariable??"",1);const level=intValue(v.tradeFixedLevel??"",1,100);const valid=VALID_ID.test(required)&&VALID_ID.test(received)&&!!(v.tradeNickname??"").trim()&&!!(v.tradeTrainerName??"").trim()&&pv!==null&&nv!==null&&pv!==nv&&(v.tradeLevelMode!=="fixed"||level!==null);const gender=v.tradeTrainerGender??"0";outputs.push({label:"Entry 1 · Choose Pokémon",code:"pbChoosePokemonForTrade("+(pv??1)+", "+(nv??2)+", :"+(required||"SPECIES")+")",valid});const lv=v.tradeLevelMode==="fixed"?String(level??"LEVEL"):"pbGetPokemon("+(pv??1)+").level";outputs.push({label:"Entry 2 · Start Trade",code:"if pbGet("+(pv??1)+") >= 0\n  pkmn = Pokemon.new(:"+(received||"SPECIES")+", "+lv+")\n  pbStartTrade(pbGet("+(pv??1)+"), pkmn, _I("+rubyString(v.tradeNickname??"Nickname")+"), _I("+rubyString(v.tradeTrainerName??"Trainer")+"), "+gender+")\nend",valid});}
      if(tool==="partyCount")outputs.push({label:"Party Count",code:"$player.party_count",valid:true});
      if(tool==="pokemonCount")outputs.push({label:"Pokémon Count",code:"$player.pokemon_count",valid:true});
      if(tool==="ablePokemonCount")outputs.push({label:"Able Pokémon Count",code:"$player.able_pokemon_count",valid:true});
      if(tool==="hasSpecies"){const s=cleanId(v.partyHasSpecies??"");const valid=VALID_ID.test(s);outputs.push({label:"Check Party Species",code:"if $player.has_species?(:"+(s||"SPECIES")+")\n  # The player has this Pokémon.\nelse\n  # The player doesn't have this Pokémon.\nend",valid});}
      if(tool==="chooseParty"){const a=intValue(v.partyChooseIndexVar??"",1),b=intValue(v.partyChooseNameVar??"",1),valid=a!==null&&b!==null&&a!==b;outputs.push({label:"Choose Party Pokémon",code:(v.partyChooseMethod??"pbChooseNonEggPokemon")+"("+(a??1)+", "+(b??2)+")\nif pbGet("+(a??1)+") >= 0\n  pkmn = pbGetPokemon("+(a??1)+")\n  # Use pkmn here.\nend",valid});}
      if(tool==="removeParty"){const i=intValue(v.removePartyIndex??"",0,5);const valid=i!==null;outputs.push({label:"Remove Party Pokémon",code:"if $player.remove_pokemon_at_index("+(i??0)+")\n  pbMessage(_INTL(\"The Pokémon was removed.\"))\nelse\n  pbMessage(_INTL(\"The Pokémon could not be removed.\"))\nend",valid});}
      if(tool==="pokemonInfo"){const a=intValue(v.pokemonInfoIndexVar??"",1),b=intValue(v.pokemonInfoNameVar??"",1);const props:Record<string,string>={name:"pkmn.name.to_s",species:"pkmn.species.to_s",level:"pkmn.level.to_s",gender:"pkmn.gender.to_s","shiny?":"pkmn.shiny?.to_s",ability_id:"pkmn.ability_id.to_s",nature_id:"pkmn.nature_id.to_s",item_id:"pkmn.item_id.to_s",hp:"pkmn.hp.to_s",totalhp:"pkmn.totalhp.to_s",status:"pkmn.status.to_s",types:'pkmn.types.join(", ")',moves:'pkmn.moves.map { |move| move.id }.join(", ")'};const valid=a!==null&&b!==null&&a!==b;outputs.push({label:"Show Pokémon Information",code:"pbChooseNonEggPokemon("+(a??1)+", "+(b??2)+")\nif pbGet("+(a??1)+") >= 0\n  pkmn = pbGetPokemon("+(a??1)+")\n  pbMessage(_INTL(\"{1}\", "+props[v.pokemonInfoProperty??"name"]+"))\nend",valid});}
      if(tool==="storageSlot"){const box=intValue(v.storageBoxIndex??"",0),slot=intValue(v.storageSlotIndex??"",0);const valid=box!==null&&slot!==null;outputs.push({label:"Read Storage Slot",code:"pkmn = $PokemonStorage["+(box??0)+"]["+(slot??0)+"]\nif pkmn\n  pbMessage(_INTL(\"{1}, Lv. {2}\", pkmn.name, pkmn.level))\nelse\n  pbMessage(_INTL(\"That storage slot is empty.\"))\nend",valid});}
      if(tool==="dexAccess"){
        const action=v.dexAccessAction??"check";
        let code="";
        if(action==="enable") code='$player.has_pokedex = true\npbMessage(_INTL("The player received the Pokédex."))';
        else if(action==="disable") code='$player.has_pokedex = false\npbMessage(_INTL("The Pokédex was taken away."))';
        else code = `if $player.has_pokedex\n  pbMessage(_INTL("The player has the Pokédex."))\nelse\n  pbMessage(_INTL("The player doesn't have the Pokédex."))\nend`;
        outputs.push({label:"Pokédex Access",code,valid:true});
      }
      if(tool==="dexSpecies"){const s=cleanId(v.dexSpecies??""),action=v.dexSpeciesAction??"register",form=intValue(v.dexForm??"",0),gender=v.dexGender??"0",shiny=v.dexShiny??"false";const valid=VALID_ID.test(s)&&(!["register","check_form"].includes(action)||form!==null);const codes:Record<string,string>={register:"$player.pokedex.register(:"+s+", "+gender+", "+(form??0)+", "+shiny+")",set_owned:"$player.pokedex.set_seen(:"+s+")\n$player.pokedex.set_owned(:"+s+")",check_seen:'if $player.seen?(:'+s+')\n  pbMessage(_INTL("This species has been seen."))\nelse\n  pbMessage(_INTL("This species has not been seen."))\nend',check_owned:'if $player.owned?(:'+s+')\n  pbMessage(_INTL("This species has been owned."))\nelse\n  pbMessage(_INTL("This species has not been owned."))\nend',check_form:'if $player.pokedex.seen_form?(:'+s+', '+gender+', '+(form??0)+', '+shiny+')\n  pbMessage(_INTL("This form has been seen."))\nelse\n  pbMessage(_INTL("This form has not been seen."))\nend',set_seen_egg:"$player.pokedex.set_seen_egg(:"+s+")",check_seen_egg:'if $player.pokedex.seen_egg?(:'+s+')\n  pbMessage(_INTL("This egg has been seen."))\nelse\n  pbMessage(_INTL("This egg has not been seen."))\nend'};outputs.push({label:"Pokédex Species",code:valid?codes[action]:"# Enter a valid species ID and form number.",valid});}
      if(tool==="dexStat"){const type=v.dexStatType??"seen_count",species=cleanId(v.dexStatSpecies??""),region=intValue(v.dexStatRegion??"",-1),variable=intValue(v.dexStatVariable??"",1);const regional=["seen_count","owned_count"].includes(type);const valid=variable!==null&&(regional?region!==null:VALID_ID.test(species));const expression=regional?"$player.pokedex."+type+"("+(region??-1)+")":"$player.pokedex."+type+"(:"+species+")";outputs.push({label:"Pokédex Statistic",code:"pbSet("+(variable??10)+", "+expression+")",valid});}
      if(tool==="regionalDex"){const action=v.regionalDexAction??"number",region=intValue(v.regionalDexRegion??"",-1),species=cleanId(v.regionalDexSpecies??""),variable=intValue(v.regionalDexVariable??"",1);const valid=region!==null&&((action!=="number")||(region>=0&&VALID_ID.test(species)))&&((action!=="number"&&action!=="length")||variable!==null);let code="";if(action==="number")code="pbSet("+(variable??10)+", pbGetRegionalNumber("+region+", :"+species+"))";else if(action==="length")code="pbSet("+(variable??10)+", pbGetRegionalDexLength("+region+"))";else if(action==="check")code="if $player.pokedex.unlocked?("+region+")\n  pbMessage(_INTL(\"This Pokédex is unlocked.\"))\nelse\n  pbMessage(_INTL(\"This Pokédex is locked.\"))\nend";else if(action==="unlock")code="$player.pokedex.unlock("+region+")";else code="$player.pokedex.lock("+region+")";outputs.push({label:"Regional Pokédex",code,valid});}
    } else if(category==="items") {
      const tool=v.itemTool??"giveItem",item=cleanId(v.giveItemId??""),qty=intValue(v.giveItemQty??"",1);
      if(tool==="giveItem"){const valid=VALID_ID.test(item)&&qty!==null;const method=v.giveItemMethod??"npc";const code=method==="ball"?"pbItemBall(:"+item+", "+qty+")":method==="silent"?"$bag.add(:"+item+", "+qty+")":"pbReceiveItem(:"+item+", "+qty+")";outputs.push({label:"Give Item",code,valid});}
      if(tool==="removeItem"||tool==="checkItem"){const id=cleanId(v[tool+"Id"]??""),q=intValue(v[tool+"Qty"]??"",1),valid=VALID_ID.test(id)&&q!==null;const code=tool==="removeItem"?"$bag.remove_all(:"+id+", "+q+")":"if $bag.has?(:"+id+", "+q+")\n  # Player has at least "+q+" "+id+"\nend";outputs.push({label:tool==="removeItem"?"Remove Item":"Check Item",code,valid});}
      if(tool==="giveMoney"||tool==="takeMoney"||tool==="checkMoney"){const amount=intValue(v[tool+"Amount"]??"",tool==="checkMoney"?0:1);const valid=amount!==null;const code=tool==="giveMoney"?"$player.money += "+amount:tool==="takeMoney"?"$player.money -= "+amount:"if $player.money >= "+amount+"\n  # Player has at least $"+amount+"\nend";outputs.push({label:tool==="giveMoney"?"Give Money":tool==="takeMoney"?"Take Money":"Check Money",code,valid});}
    } else if(category==="shops") {
      const tool=v.shopTool??"mart";
      if(tool==="mart"||tool==="bpShop"){const stock=(v[tool==="mart"?"martStock":"bpStock"]??"").split(/[\s,;]+/).map(x=>x.trim().toUpperCase()).filter(Boolean);const valid=stock.length>0&&stock.every(x=>VALID_ID.test(x));const speech=(v[tool==="mart"?"martSpeech":"bpSpeech"]??"").trim();const args=["["+[...new Set(stock)].map(x=>":"+x).join(", ")+"]"];if(tool==="mart"){if(speech||f.martCannotSell)args.push(speech?rubyString(speech):"nil");if(f.martCannotSell)args.push("true");}else if(speech)args.push(rubyString(speech));outputs.push({label:tool==="mart"?"PokéMart":"Battle Point Shop",code:(tool==="mart"?"pbPokemonMart":"pbBattlePointShop")+"("+args.join(", ")+")",valid});}
      if(tool==="setPokemonCenter")outputs.push({label:"Set Pokémon Center",code:"pbSetPokemonCenter",valid:true});
      if(tool==="pokeCenterPc")outputs.push({label:"Open Pokémon Center PC",code:"pbPokeCenterPC",valid:true});
      if(tool==="healParty")outputs.push({label:"Heal Party",code:"$player.heal_party",valid:true});
    } else if(category==="player") {
      const tool=v.playerTool??"nameEntry";
      if(tool==="nameEntry"){const prompt=v.namePrompt??"",def=v.nameDefault??"",min=intValue(v.nameMin??"",0,30),max=intValue(v.nameMax??"",1,30),variable=intValue(v.nameVariable??"",1,9999);const valid=!!prompt.trim()&&min!==null&&max!==null&&variable!==null&&min<=max&&def.length<=max;outputs.push({label:"General Naming Screen",code:"pbSet("+(variable??20)+", pbEnterText(_INTL("+rubyString(prompt)+"), "+(min??0)+", "+(max??12)+", "+rubyString(def)+"))",valid});}
      if(tool==="playerName"){const prompt=v.playerNamePrompt??"",min=intValue(v.playerNameMin??"",0,30),max=intValue(v.playerNameMax??"",1,30);const valid=!!prompt.trim()&&min!==null&&max!==null&&min<=max;outputs.push({label:"Rename Player",code:"new_name = pbEnterPlayerName(_INTL("+rubyString(prompt)+"), "+(min??0)+", "+(max??12)+", $player.name)\n$player.name = new_name if new_name && new_name.length > 0",valid});}
      if(tool==="playerAction"){const action=v.playerAction??"money_add",amount=intValue(v.playerValue??"",0,999999999),character=intValue(v.playerCharacter??"",1,9999),name=v.playerText??"";let code="",valid=true;if(action==="money_set") {valid=amount!==null;code="$player.money = "+(amount??0);}if(action==="money_add"){valid=amount!==null;code="$player.money += "+(amount??0);}if(action==="money_take"){valid=amount!==null;code="$player.money -= "+(amount??0);}if(action==="money_check"){valid=amount!==null;code="if $player.money >= "+(amount??0)+"\n  # The player has enough money.\nelse\n  # The player doesn't have enough money.\nend";}if(action==="name_set"){valid=!!name.trim()&&name.length<=12;code="$player.name = "+rubyString(name);}if(action==="character"){valid=character!==null;code="pbChangePlayer("+(character??1)+")";}outputs.push({label:"Player Action",code,valid});}
    } else if(category==="world") {
      const tool=v.worldTool??"weather";
      if(tool==="weather"){const power=intValue(v.worldWeatherPower??"",0,9),duration=intValue(v.worldWeatherDuration??"",0);const valid=power!==null&&duration!==null;outputs.push({label:"Map Weather",code:"$game_screen.weather(:"+cleanId(v.worldWeather??"Rain")+", "+(power??9)+", "+(duration??0)+")",valid});}
      if(tool==="screen"){const effect=v.screenEffect??"flash",min=effect==="tone"?-255:0;const r=Number(v.screenRed),g=Number(v.screenGreen),b=Number(v.screenBlue),a=Number(v.screenAlpha),frames=intValue(v.screenFrames??"",0);const valid=[r,g,frames].every(Number.isInteger)&&r>=min&&r<=255&&g>=min&&g<=255&&(effect==="shake"||Number.isInteger(b)&&b>=min&&b<=255&&Number.isInteger(a)&&a>=0&&a<=255)&&frames!==null;let code="";if(effect==="flash")code="$game_screen.start_flash(Color.new("+r+", "+g+", "+b+", "+a+"), "+frames+")";if(effect==="shake")code="$game_screen.start_shake("+r+", "+g+", "+frames+")";if(effect==="tone")code="$game_screen.start_tone_change(Tone.new("+r+", "+g+", "+b+", "+a+"), "+frames+")";outputs.push({label:"Screen Effect",code,valid});}
    }
    return outputs;
  },[category,values,flags]);

  const renderCategoryForm = () => {
    if(category==="text") return <><div className="generator-heading">Text & Dialogue</div><p className="generator-description">Format a message string using Essentials' rich-text tags. Insert the result into a message command or use it with pbMessage.</p>{textArea("Message text","text","Type your dialogue…")}<div className="generator-tool-checks">{checkField("Bold","text_bold")}{checkField("Italic","text_italic")}{checkField("Underline","text_underline")}{checkField("Strikethrough","text_strike")}</div>{field("Custom text colour (HEX, optional)","textColor","e.g. FFFFFF")}</>;
    if(category==="rules") return <><div className="generator-heading">Battle Rules</div><p className="generator-description">Configure the next battle. Rules must be set before calling the battle command. Each rule becomes its own setBattleRule call.</p>{ruleEditor("rules")}</>;
    if(category==="trainer") return <><div className="generator-heading">Trainer Battle</div><p className="generator-description">Generate a TrainerBattle.start call. Trainer type and name must match your Trainers PBS data.</p>{field("Trainer type ID","trainerType","YOUNGSTER")}{field("Trainer name","trainerName","Joey")}{field("Trainer version (optional)","trainerVersion","Default version","number",0)}<div className="generator-field-group"><div className="generator-field-title">Optional battle properties — separate entry</div>{checkField("Enable battle rules","trainerUseRules")}{flags.trainerUseRules&&ruleEditor("trainer")}</div></>;
    if(category==="wild") return <><div className="generator-heading">Wild Battles</div><p className="generator-description">Generate single, double or triple wild encounters with optional rules as a separate entry.</p>{selectField("Battle format","wildFormat",[{value:"1",label:"Single wild battle"},{value:"2",label:"Double wild battle"},{value:"3",label:"Triple wild battle"}])}{[1,2,3].slice(0,Number(values.wildFormat??"1")).map(i=><div className="generator-field-group" key={i}><div className="generator-field-title">Wild Pokémon {i}</div>{field("Species ID","wildSpecies"+i,"PIKACHU")}{field("Level","wildLevel"+i,"5","number",1,100)}</div>)}<div className="generator-field-group"><div className="generator-field-title">Optional battle properties — separate entry</div>{checkField("Enable battle rules","wildUseRules")}{flags.wildUseRules&&ruleEditor("wild")}</div></>;
    if(category==="conditions") return <><div className="generator-heading">Conditional Branches</div><p className="generator-description">Build a Ruby if/else block for an event Script command.</p>{selectField("Condition type","conditionType",[{value:"switch",label:"Game switch"},{value:"variable",label:"Game variable"},{value:"money",label:"Player money"},{value:"item",label:"Bag contains item"}])}{values.conditionType==="switch"&&field("Switch ID","conditionSwitch","1","number",1)}{values.conditionType==="variable"&&<>{field("Variable ID","conditionVariable","1","number",1)}{selectField("Comparison","conditionVariableOperator",[{value:">=",label:"Greater than or equal"},{value:"==",label:"Equal to"},{value:"!=",label:"Not equal to"},{value:">",label:"Greater than"},{value:"<=",label:"Less than or equal"},{value:"<",label:"Less than"}])}{field("Compare value","conditionVariableValue","5","number")}</>}{values.conditionType==="money"&&field("Required money","conditionMoney","500","number",0)}{values.conditionType==="item"&&<>{field("Item ID","conditionItem","POTION")}{field("Quantity","conditionItemQty","1","number",1)}</>}{checkField("Include an else branch","conditionElse")}</>;
    if(category==="pokemon") return <><div className="generator-heading">Pokémon & Party</div><p className="generator-description">Gifts, eggs, custom Pokémon, trades, party helpers, storage and Pokédex utilities.</p>{selectField("Generator","pokemonTool",[{value:"give",label:"Give a Pokémon"},{value:"foreign",label:"Foreign Pokémon"},{value:"egg",label:"Generate an Egg"},{value:"custom",label:"Customized Pokémon"},{value:"trade",label:"NPC Trade"},{value:"partyCount",label:"Party Count"},{value:"pokemonCount",label:"Pokémon Count"},{value:"ablePokemonCount",label:"Able Pokémon Count"},{value:"hasSpecies",label:"Check Party Species"},{value:"chooseParty",label:"Choose Party Pokémon"},{value:"removeParty",label:"Remove Party Pokémon"},{value:"pokemonInfo",label:"Show Pokémon Information"},{value:"storageSlot",label:"Read Storage Slot"},{value:"dexAccess",label:"Pokédex Access"},{value:"dexSpecies",label:"Pokédex Species"},{value:"dexStat",label:"Pokédex Statistic"},{value:"regionalDex",label:"Regional Pokédex"}])}
      {values.pokemonTool==="give"&&<>{field("Species ID","givePokemonSpecies","PIKACHU")}{field("Level","givePokemonLevel","5","number",1,100)}{selectField("Giving method","givePokemonMethod",[{value:"pbAddPokemon",label:"Normal gift · pbAddPokemon"},{value:"pbAddPokemonSilent",label:"Silent addition · pbAddPokemonSilent"},{value:"pbAddToParty",label:"Party only · pbAddToParty"},{value:"pbAddToPartySilent",label:"Party only, silent · pbAddToPartySilent"}])}</>}
      {values.pokemonTool==="foreign"&&<>{field("Species ID","foreignPokemonSpecies","PIKACHU")}{field("Level","foreignPokemonLevel","5","number",1,100)}{field("Original Trainer name","foreignPokemonOT","Trainer")}{field("Nickname (optional)","foreignPokemonNickname","")}{selectField("Gender","foreignPokemonGender",[{value:"0",label:"Unspecified"},{value:"1",label:"Male"},{value:"2",label:"Female"}])}</>}
      {values.pokemonTool==="egg"&&field("Egg species ID","eggPokemonSpecies","PIKACHU")}
      {values.pokemonTool==="custom"&&<>{field("Species ID","customPokemonSpecies","PIKACHU")}{field("Level","customPokemonLevel","5","number",1,100)}{field("Nickname","customPokemonNickname","Optional")}{selectField("Shiny","customPokemonShiny",[{value:"",label:"Default"},{value:"true",label:"Shiny"},{value:"false",label:"Not shiny"}])}{field("Nature ID","customPokemonNature","Optional")}{selectField("Gender","customPokemonGender",[{value:"0",label:"Default"},{value:"male",label:"Male"},{value:"female",label:"Female"}])}{field("Ability ID","customPokemonAbility","Optional")}{field("Held item ID","customPokemonItem","Optional")}{field("Moves (comma-separated IDs)","customPokemonMoves","TACKLE, GROWL")}<div className="generator-field-title">Optional IVs (0–31) and EVs (0–252)</div><div className="generator-stat-grid">{["HP","ATTACK","DEFENSE","SPECIAL_ATTACK","SPECIAL_DEFENSE","SPEED"].map(stat=><div key={stat}><span>{stat.replace("_"," ")}</span>{field("IV","customIV_"+stat,"", "number",0,31)}{field("EV","customEV_"+stat,"","number",0,252)}</div>)}</div></>}
      {values.pokemonTool==="trade"&&<>{field("Required species","tradeRequiredSpecies","PIDGEY")}{field("Received species","tradeReceivedSpecies","BELLSPROUT")}{field("Received nickname","tradeNickname","Bellsprout")}{field("Trainer name","tradeTrainerName","NPC")}{selectField("Trainer gender","tradeTrainerGender",[{value:"0",label:"Unspecified"},{value:"1",label:"Male"},{value:"2",label:"Female"}])}{selectField("Received Pokémon level","tradeLevelMode",[{value:"same",label:"Match offered Pokémon level"},{value:"fixed",label:"Fixed level"}])}{values.tradeLevelMode==="fixed"&&field("Fixed level","tradeFixedLevel","5","number",1,100)}{field("Party index variable","tradePartyVariable","1","number",1)}{field("Pokémon name variable","tradeNameVariable","2","number",1)}</>}
      {values.pokemonTool==="hasSpecies"&&field("Species ID","partyHasSpecies","PIKACHU")}
      {values.pokemonTool==="chooseParty"&&<>{selectField("Selection method","partyChooseMethod",[{value:"pbChoosePokemon",label:"Any party member · eggs allowed"},{value:"pbChooseNonEggPokemon",label:"Non-egg Pokémon"},{value:"pbChooseAblePokemon",label:"Able Pokémon · not fainted or an egg"}])}{field("Selected index variable","partyChooseIndexVar","1","number",1)}{field("Name variable","partyChooseNameVar","2","number",1)}</>}
      {values.pokemonTool==="removeParty"&&field("Party index (0–5)","removePartyIndex","0","number",0,5)}
      {values.pokemonTool==="pokemonInfo"&&<>{field("Selected index variable","pokemonInfoIndexVar","1","number",1)}{field("Name variable","pokemonInfoNameVar","2","number",1)}{selectField("Information to show","pokemonInfoProperty",["name","species","level","gender","shiny?","ability_id","nature_id","item_id","hp","totalhp","status","types","moves"].map(x=>({value:x,label:x})))}</>}
      {values.pokemonTool==="storageSlot"&&<>{field("Storage box index","storageBoxIndex","0","number",0)}{field("Slot index","storageSlotIndex","0","number",0)}</>}
      {values.pokemonTool==="dexAccess"&&selectField("Action","dexAccessAction",[{value:"enable",label:"Give the Pokédex"},{value:"disable",label:"Take away the Pokédex"},{value:"check",label:"Check Pokédex ownership"}])}
      {values.pokemonTool==="dexSpecies"&&<>{field("Species ID","dexSpecies","PIKACHU")}{selectField("Action","dexSpeciesAction",[{value:"register",label:"Register seen/owned details"},{value:"set_owned",label:"Mark as seen and owned"},{value:"check_seen",label:"Check seen"},{value:"check_owned",label:"Check owned"},{value:"check_form",label:"Check seen form"},{value:"set_seen_egg",label:"Mark egg seen"},{value:"check_seen_egg",label:"Check egg seen"}])}{field("Form number","dexForm","0","number",0)}{selectField("Gender","dexGender",[{value:"0",label:"Genderless"},{value:"1",label:"Male"},{value:"2",label:"Female"}])}{selectField("Shiny","dexShiny",[{value:"false",label:"Not shiny"},{value:"true",label:"Shiny"}])}</>}
      {values.pokemonTool==="dexStat"&&<>{selectField("Statistic","dexStatType",[{value:"seen_count",label:"Species seen count"},{value:"owned_count",label:"Species owned count"},{value:"caught_count",label:"Times species caught"},{value:"defeated_count",label:"Times species defeated"},{value:"battled_count",label:"Times species battled"},{value:"seen_forms_count",label:"Forms seen for species"}])}{["seen_count","owned_count"].includes(values.dexStatType??"")?field("Regional Dex ID","dexStatRegion","-1","number",-1):field("Species ID","dexStatSpecies","PIKACHU")}{field("Result variable ID","dexStatVariable","10","number",1)}</>}
      {values.pokemonTool==="regionalDex"&&<>{selectField("Action","regionalDexAction",[{value:"number",label:"Get regional number"},{value:"length",label:"Get Dex length"},{value:"check",label:"Check unlocked"},{value:"unlock",label:"Unlock Dex"},{value:"lock",label:"Lock Dex"}])}{field("Regional Dex ID","regionalDexRegion","0","number",-1)}{values.regionalDexAction==="number"&&field("Species ID","regionalDexSpecies","PIKACHU")}{["number","length"].includes(values.regionalDexAction??"")&&field("Result variable ID","regionalDexVariable","10","number",1)}</>}
    </>;
    if(category==="items") return <><div className="generator-heading">Items & Rewards</div><p className="generator-description">Give or remove items, check the Bag, and manage the player's money.</p>{selectField("Generator","itemTool",[{value:"giveItem",label:"Give Item"},{value:"removeItem",label:"Remove Item"},{value:"checkItem",label:"Check Item"},{value:"giveMoney",label:"Give Money"},{value:"takeMoney",label:"Take Money"},{value:"checkMoney",label:"Check Money"}])}
      {values.itemTool==="giveItem"&&<>{selectField("Giving method","giveItemMethod",[{value:"npc",label:"NPC Gift · pbReceiveItem"},{value:"ball",label:"Ground Item Ball · pbItemBall"},{value:"silent",label:"Silent Bag Addition · $bag.add"}])}{field("Item ID","giveItemId","POTION")}{field("Quantity","giveItemQty","1","number",1)}</>}
      {["removeItem","checkItem"].includes(values.itemTool??"")&&<>{field("Item ID",values.itemTool+"Id","POTION")}{field("Quantity",values.itemTool+"Qty","1","number",1)}</>}
      {["giveMoney","takeMoney","checkMoney"].includes(values.itemTool??"")&&field("Amount",""+values.itemTool+"Amount","500","number",values.itemTool==="checkMoney"?0:1)}
    </>;
    if(category==="shops") return <><div className="generator-heading">PokéMart & PokéCenter</div><p className="generator-description">Generate shop calls, Battle Point exchanges, PC access and party healing commands.</p>{selectField("Generator","shopTool",[{value:"mart",label:"PokéMart"},{value:"bpShop",label:"Battle Point Shop"},{value:"setPokemonCenter",label:"Set Pokémon Center"},{value:"pokeCenterPc",label:"Open Pokémon Center PC"},{value:"healParty",label:"Heal Party"}])}
      {["mart","bpShop"].includes(values.shopTool??"")&&<>{textArea("Item stock IDs (comma or newline separated)",values.shopTool==="mart"?"martStock":"bpStock","POKEBALL, POTION, ANTIDOTE")}{field("Welcome message (optional)",values.shopTool==="mart"?"martSpeech":"bpSpeech","Welcome!")}{values.shopTool==="mart"&&checkField("Buying only (disable selling)","martCannotSell")}</>}
    </>;
    if(category==="player") return <><div className="generator-heading">Player & Naming</div><p className="generator-description">Change player details and open Essentials' built-in naming screens.</p>{selectField("Generator","playerTool",[{value:"nameEntry",label:"General Naming Screen"},{value:"playerName",label:"Rename Player"},{value:"playerAction",label:"Player Action"}])}
      {values.playerTool==="nameEntry"&&<>{field("Prompt","namePrompt","What should it be called?")}{field("Default text (optional)","nameDefault","")}{field("Minimum characters","nameMin","0","number",0,30)}{field("Maximum characters","nameMax","12","number",1,30)}{field("Store result in game variable","nameVariable","20","number",1,9999)}</>}
      {values.playerTool==="playerName"&&<>{field("Prompt","playerNamePrompt","What is your name?")}{field("Minimum characters","playerNameMin","1","number",0,30)}{field("Maximum characters","playerNameMax","12","number",1,30)}</>}
      {values.playerTool==="playerAction"&&<>{selectField("Action","playerAction",[{value:"money_set",label:"Set money"},{value:"money_add",label:"Give money"},{value:"money_take",label:"Take money"},{value:"money_check",label:"Check money"},{value:"name_set",label:"Set player name"},{value:"character",label:"Change player character"}])}{values.playerAction?.startsWith("money_")&&field("Amount","playerValue","500","number",0)}{values.playerAction==="name_set"&&field("Player name","playerText","Hero")}{values.playerAction==="character"&&field("Character ID","playerCharacter","1","number",1,9999)}</>}
    </>;
    return <><div className="generator-heading">World & Screen Effects</div><p className="generator-description">Generate safe, focused commands for map weather and screen effects.</p>{selectField("Generator","worldTool",[{value:"weather",label:"Map Weather"},{value:"screen",label:"Screen Effect"}])}
      {values.worldTool==="weather"&&<>{selectField("Weather","worldWeather",["None","Rain","Storm","Snow","Blizzard","Sandstorm","HeavyRain","Sun","Fog"].map(x=>({value:x,label:x})))}{field("Intensity (0–9)","worldWeatherPower","9","number",0,9)}{field("Fade-in duration","worldWeatherDuration","0","number",0)}</>}
      {values.worldTool==="screen"&&<>{selectField("Effect","screenEffect",[{value:"flash",label:"Flash"},{value:"shake",label:"Shake"},{value:"tone",label:"Tone change"}])}{field(values.screenEffect==="shake"?"Power":"Red","screenRed","255","number",values.screenEffect==="tone"?-255:0,255)}{field(values.screenEffect==="shake"?"Speed":"Green","screenGreen","255","number",values.screenEffect==="tone"?-255:0,255)}{values.screenEffect!=="shake"&&<>{field("Blue","screenBlue","255","number",values.screenEffect==="tone"?-255:0,255)}{field(values.screenEffect==="tone"?"Gray":"Alpha","screenAlpha","255","number",0,255)}</>}{field("Duration (frames)","screenFrames","20","number",0)}</>}
    </>;
  };

  const copy = async (code:string,label:string) => { try { await navigator.clipboard.writeText(code); setCopyStatus(label+" copied"); } catch { setCopyStatus("Clipboard unavailable. Select the preview and copy it manually."); } };
  const categoryGroups=[...new Set(CATEGORIES.map(c=>c.group))];
  return <div className="script-generator-panel script-generator-full">
    <div className="script-list-header"><button className="snippet-back-btn" onClick={onBack}>‹ Scripts</button><span>Essentials Toolkit · Script Generator</span></div>
    <div className="script-generator-body">
      <div className="script-generator-nav">
        {categoryGroups.map(group=><div className="generator-nav-group" key={group}><div className="generator-nav-heading">{group}</div>{CATEGORIES.filter(c=>c.group===group).map(item=><button key={item.id} className={"script-generator-nav-item"+(category===item.id?" selected":"")} onClick={()=>{setCategory(item.id);setCopyStatus("");}}>{item.title}</button>)}</div>)}
      </div>
      <div className="script-generator-form">
        {renderCategoryForm()}
        {outputs.map(output=><div className="generator-preview-block" key={output.label}>
          <div className="generator-preview-title">{output.label}</div>
          <pre>{output.code}</pre>
          <div className="generator-output-actions">
            <button onClick={()=>void copy(output.code,output.label)} disabled={!output.valid}>Copy</button>
            <button onClick={()=>onInsert(output.insertCode??output.code)} disabled={!canInsert||!output.valid}>Insert at cursor</button>
          </div>
          {!output.valid&&<p className="generator-error">Check the required fields before copying or inserting.</p>}
        </div>)}
        {copyStatus&&<div className="generator-copy-status">{copyStatus}</div>}
        {!canInsert&&<div className="generator-insert-hint">Select a script before inserting generated code.</div>}
      </div>
    </div>
  </div>;
}
