"use client";

import type { ReactNode } from "react";
import "./listing-card.css";

export type CatalogMapUnit = {
  id: string;
  label: string;
  price: ReactNode;
  facts: ReactNode;
};

export type CatalogMapUnitListProps = {
  project: string;
  subtitle?: string;
  units: readonly CatalogMapUnit[];
  activeId?: string | null;
  highlightedId?: string | null;
  onHighlight?: (id: string | null) => void;
} & (
  | {
      hrefForUnit?: undefined;
      onOpen: (id: string, trigger: HTMLButtonElement) => void;
    }
  | {
      hrefForUnit: (id: string) => string;
      onOpen: (id: string, trigger: HTMLAnchorElement) => void;
    }
);

export function CatalogMapUnitList(props: CatalogMapUnitListProps) {
  return (
    <section className="catalog-map-units" aria-label={props.project}>
      <h3>{props.project}</h3>
      {props.subtitle && <p>{props.subtitle}</p>}
      <ul>
        {props.units.map((unit) => {
          const content = (
            <>
              <span className="catalog-map-unit-main">
                <strong>{unit.label}</strong>
                <b>{unit.price}</b>
              </span>
              {unit.facts && (
                <span className="catalog-map-unit-facts">{unit.facts}</span>
              )}
            </>
          );
          const interaction = {
            "aria-current": props.activeId === unit.id || undefined,
            "data-brushed": props.highlightedId === unit.id || undefined,
            onPointerEnter: () => props.onHighlight?.(unit.id),
            onPointerLeave: () => props.onHighlight?.(null),
            onFocus: () => props.onHighlight?.(unit.id),
            onBlur: () => props.onHighlight?.(null),
          };
          return (
            <li key={unit.id}>
              {props.hrefForUnit ? (
                <a
                  {...interaction}
                  href={props.hrefForUnit(unit.id)}
                  data-no-route-progress
                  onClick={(event) => {
                    if (
                      event.defaultPrevented ||
                      event.button !== 0 ||
                      event.metaKey ||
                      event.ctrlKey ||
                      event.altKey ||
                      event.shiftKey
                    )
                      return;
                    event.preventDefault();
                    props.onOpen(unit.id, event.currentTarget);
                  }}
                >
                  {content}
                </a>
              ) : (
                <button
                  {...interaction}
                  type="button"
                  onClick={(event) =>
                    props.onOpen(unit.id, event.currentTarget)
                  }
                >
                  {content}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
