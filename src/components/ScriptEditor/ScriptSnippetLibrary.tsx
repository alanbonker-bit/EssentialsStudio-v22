import { useMemo, useState } from "react";

type Snippet = {
  id: string;
  title: string;
  category: "Essentials" | "Battles" | "Ruby" | "Plugin templates";
  description: string;
  code: string;
  note?: string;
};

const SNIPPETS: Snippet[] = [
  {
    id: "message",
    title: "Show a message",
    category: "Essentials",
    description: "Display a standard in-game message.",
    code: 'pbMessage("Hello, world!")',
  },
  {
    id: "receive-item",
    title: "Give the player an item",
    category: "Essentials",
    description: "Attempt to give the player one item. Replace the item ID and quantity.",
    code: 'pbReceiveItem(:POTION, 1)',
    note: "Uses an Essentials item ID. Check bag capacity and the return value if your event needs custom handling.",
  },
  {
    id: "wild-battle",
    title: "Start a wild battle",
    category: "Battles",
    description: "Start a wild Pokémon battle with the chosen species and level.",
    code: 'pbWildBattle(:PIKACHU, 5)',
    note: "Replace the species and level with valid values from your project.",
  },
  {
    id: "trainer-battle",
    title: "Start a trainer battle",
    category: "Battles",
    description: "Trainer battle starter with placeholders for the trainer type and trainer name.",
    code: 'TrainerBattle.start(:TRAINER_TYPE, "TRAINER_NAME")',
    note: "The trainer type and name must match an entry in your Trainers PBS data. Add any separate battle rules your event requires.",
  },
  {
    id: "switch",
    title: "Set a game switch",
    category: "Ruby",
    description: "Turn a game switch on or off.",
    code: '$game_switches[1] = true',
  },
  {
    id: "variable",
    title: "Set a game variable",
    category: "Ruby",
    description: "Assign a value to a game variable.",
    code: '$game_variables[1] = 10',
  },
  {
    id: "conditional",
    title: "Conditional block",
    category: "Ruby",
    description: "Run code only when a condition is true.",
    code: 'if $game_switches[1]\n  pbMessage("The switch is ON.")\nelse\n  pbMessage("The switch is OFF.")\nend',
  },
  {
    id: "each-party",
    title: "Loop through the party",
    category: "Ruby",
    description: "Run a block once for each Pokémon in the player's party.",
    code: '$player.party.each do |pokemon|\n  # Do something with this Pokémon.\nend',
  },
  {
    id: "plugin-module",
    title: "Plugin module scaffold",
    category: "Plugin templates",
    description: "A namespaced starting point for organizing custom plugin code.",
    code: 'module ExamplePlugin\n  # Keep this plugin\'s methods and constants inside this module.\n\n  def self.example_method\n    # Add your plugin logic here.\n  end\nend',
    note: "This is a Ruby organization template, not a complete installable plugin. Follow the plugin's own metadata and loading requirements.",
  },
  {
    id: "plugin-method",
    title: "Reusable plugin method",
    category: "Plugin templates",
    description: "A small method template that can be called by your own plugin code.",
    code: 'module ExamplePlugin\n  def self.show_notice\n    pbMessage("This message came from ExamplePlugin.")\n  end\nend',
    note: "Rename the module and method to avoid conflicts with other scripts or plugins.",
  },
];

interface Props {
  onBack: () => void;
  onInsert: (code: string) => void;
  canInsert: boolean;
}

export function ScriptSnippetLibrary({ onBack, onInsert, canInsert }: Props) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [selectedId, setSelectedId] = useState(SNIPPETS[0].id);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return SNIPPETS.filter((snippet) => {
      const matchesCategory = category === "All" || snippet.category === category;
      const matchesQuery = !q || [snippet.title, snippet.description, snippet.category, snippet.code]
        .some((value) => value.toLowerCase().includes(q));
      return matchesCategory && matchesQuery;
    });
  }, [query, category]);

  const selected = filtered.find((snippet) => snippet.id === selectedId) ?? filtered[0] ?? null;

  return (
    <div className="script-snippet-library">
      <div className="script-list-header">
        <button className="snippet-back-btn" onClick={onBack}>‹ Scripts</button>
        <span>Snippet Library</span>
      </div>
      <div className="snippet-library-tools">
        <input
          className="snippet-search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search snippets..."
          aria-label="Search snippets"
        />
        <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Filter snippet category">
          <option>All</option>
          <option>Essentials</option>
          <option>Battles</option>
          <option>Ruby</option>
          <option>Plugin templates</option>
        </select>
      </div>
      <div className="snippet-library-list">
        {filtered.map((snippet) => (
          <button
            key={snippet.id}
            className={`snippet-library-item${selected?.id === snippet.id ? " selected" : ""}`}
            onClick={() => setSelectedId(snippet.id)}
          >
            <span className="snippet-library-item-title">{snippet.title}</span>
            <span className="snippet-library-item-meta">{snippet.category}</span>
            <span className="snippet-library-item-description">{snippet.description}</span>
          </button>
        ))}
        {filtered.length === 0 && <div className="snippet-library-empty">No matching snippets.</div>}
      </div>
      {selected && (
        <div className="snippet-library-preview">
          <div className="snippet-preview-heading">{selected.title}</div>
          <pre>{selected.code}</pre>
          {selected.note && <p>{selected.note}</p>}
          <button className="snippet-insert-btn" onClick={() => onInsert(selected.code)} disabled={!canInsert}>
            Insert at Cursor
          </button>
          {!canInsert && <span className="snippet-insert-hint">Select a script before inserting.</span>}
        </div>
      )}
    </div>
  );
}
