"use client";

import { useReducer } from "react";

type AreaSearch = {
  liveBbox: string | null;
  appliedBbox: string | null;
  follow: boolean;
};

type Action =
  | { type: "settle"; bbox: string }
  | { type: "follow"; enabled: boolean }
  | { type: "apply" }
  | { type: "clear" }
  | { type: "reset" };

export const initialAreaSearch: AreaSearch = {
  liveBbox: null,
  appliedBbox: null,
  follow: false,
};

export function areaSearchReducer(
  state: AreaSearch,
  action: Action,
): AreaSearch {
  switch (action.type) {
    case "settle":
      if (state.liveBbox === action.bbox) return state;
      return {
        ...state,
        liveBbox: action.bbox,
        appliedBbox: state.follow ? action.bbox : state.appliedBbox,
      };
    case "apply":
      return { ...state, appliedBbox: state.liveBbox };
    case "follow":
      return {
        ...state,
        follow: action.enabled,
        appliedBbox: action.enabled ? state.liveBbox : state.appliedBbox,
      };
    case "clear":
      return { ...state, follow: false, appliedBbox: null };
    case "reset":
      return initialAreaSearch;
  }
}

/** The host keys its catalogue read on appliedBbox. The map reports settled views. */
export function useCatalogMapAreaSearch() {
  const [state, dispatch] = useReducer(areaSearchReducer, initialAreaSearch);
  return {
    appliedBbox: state.appliedBbox,
    follow: state.follow,
    canApply:
      !state.follow &&
      state.liveBbox !== null &&
      state.liveBbox !== state.appliedBbox,
    onSettle: (bbox: string) => dispatch({ type: "settle", bbox }),
    setFollow: (enabled: boolean) => dispatch({ type: "follow", enabled }),
    apply: () => dispatch({ type: "apply" }),
    clear: () => dispatch({ type: "clear" }),
    reset: () => dispatch({ type: "reset" }),
  };
}
