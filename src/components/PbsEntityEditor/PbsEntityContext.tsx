import { createContext, useContext } from "react";
import type { PbsIndex } from "../../services/pbsIndex";

interface PbsEntityContextType {
  pbsIndex: PbsIndex;
  projectPath: string;
  mapNames: Map<number, string>;
  essentialsVersion: string | null;
}

export const PbsEntityContext = createContext<PbsEntityContextType>({
  pbsIndex: new Map(),
  projectPath: "",
  mapNames: new Map(),
  essentialsVersion: null,
});

export function usePbsEntityContext() {
  return useContext(PbsEntityContext);
}
