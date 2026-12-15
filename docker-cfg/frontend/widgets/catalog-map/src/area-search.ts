"use client";

import { useReducer } from "react";

type SettledCamera = { latitude: number; longitude: number; zoom: number };

type AreaSearch = {
  liveBbox: string | null;
  appliedBbox: string | null;
  follow: boolean;
  /**
   * A viewport the visitor did not choose: the one the map opened on, or the same place after the map was resized
   * (a collapsing column, a side panel). It offers no "search this area".
   */
  quietBbox: string | null;
  camera: SettledCamera | null;
};

type Action =
  | { type: "settle"; bbox: string; camera?: SettledCamera }
  | { type: "follow"; enabled: boolean }
  | { type: "apply" }
  | { type: "clear" }
  | { type: "reset" };

export const initialAreaSearch: AreaSearch = {
  liveBbox: null,
  appliedBbox: null,
  follow: false,
  quietBbox: null,
  camera: null,
};

function samePlace(a: SettledCamera | null, b: SettledCamera | undefined) {
  return (
    !!a &&
    !!b &&
    Math.abs(a.latitude - b.latitude) < 1e-6 &&
    Math.abs(a.longitude - b.longitude) < 1e-6 &&
    Math.abs(a.zoom - b.zoom) < 1e-3
  );
}

/** Whether the visitor moved the map since the last search (or since it opened). */
export function canApplyArea(state: AreaSearch): boolean {
  return (
    !state.follow &&
    state.liveBbox !== null &&
    state.liveBbox !== state.appliedBbox &&
    state.liveBbox !== state.quietBbox
  );
}

export function areaSearchReducer(
  state: AreaSearch,
  action: Action,
): AreaSearch {
  switch (action.type) {
    case "settle": {
      if (state.liveBbox === action.bbox) return state;
      // The first view, or a resize of a view that offered nothing, stays quiet.
      const quiet =
        state.liveBbox === null ||
        (samePlace(state.camera, action.camera) && !canApplyArea(state));
      return {
        ...state,
        liveBbox: action.bbox,
        appliedBbox: state.follow ? action.bbox : state.appliedBbox,
        quietBbox: quiet ? action.bbox : state.quietBbox,
        camera: action.camera ?? null,
      };
    }
    case "apply":
      return { ...state, appliedBbox: state.liveBbox };
    case "follow":
      return {
        ...state,
        follow: action.enabled,
        appliedBbox: action.enabled ? state.liveBbox : state.appliedBbox,
      };
    case "clear":
      return { ...state, follow: false, appliedBbox: null, quietBbox: state.liveBbox };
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
    canApply: canApplyArea(state),
    /** Pass the map's `onSettle` straight through: the camera tells a resize from a move. */
    onSettle: (bbox: string, camera?: SettledCamera) =>
      dispatch({ type: "settle", bbox, camera }),
    setFollow: (enabled: boolean) => dispatch({ type: "follow", enabled }),
    apply: () => dispatch({ type: "apply" }),
    clear: () => dispatch({ type: "clear" }),
    reset: () => dispatch({ type: "reset" }),
  };
}
