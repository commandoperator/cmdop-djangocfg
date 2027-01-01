import { createContext, useContext } from "react";
import { sharedSlot } from "../../core/conversation/shared-state";

// Shell and session can come from different entries of the same package.
export const AskTarget = sharedSlot("ask-target", () => createContext(""));
export const useAskTarget = () => useContext(AskTarget);
