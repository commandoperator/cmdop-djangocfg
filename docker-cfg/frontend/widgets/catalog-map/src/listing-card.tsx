"use client";

import { useState } from "react";
import "./listing-card.css";

export type CatalogMapListingCardProps = {
  title: string;
  location: string;
  price: string;
  facts: string;
  image?: string;
  selected?: boolean;
  precisionLabel?: string;
  openLabel: string;
  onSelect: () => void;
  onOpen: () => void;
  onHighlight?: (highlighted: boolean) => void;
};

export function CatalogMapListingCard(props: CatalogMapListingCardProps) {
  const [failedImage, setFailedImage] = useState<string>();
  return (
    <article
      className="catalog-map-card"
      data-selected={props.selected || undefined}
      onPointerEnter={() => props.onHighlight?.(true)}
      onPointerLeave={() => props.onHighlight?.(false)}
      onFocus={() => props.onHighlight?.(true)}
      onBlur={() => props.onHighlight?.(false)}
    >
      <button
        className="catalog-map-card-select"
        type="button"
        aria-pressed={!!props.selected}
        aria-label={props.title}
        onClick={props.onSelect}
      >
        <span className="catalog-map-card-image">
          {props.image && failedImage !== props.image && (
            <img
              src={props.image}
              alt=""
              onError={() => setFailedImage(props.image)}
            />
          )}
        </span>
        <span className="catalog-map-card-info">
          <strong>{props.title}</strong>
          <span>{props.location}</span>
          <b>{props.price}</b>
          <span>{props.facts}</span>
        </span>
      </button>
      <footer>
        {props.precisionLabel && <small>{props.precisionLabel}</small>}
        <button type="button" onClick={props.onOpen}>
          {props.openLabel}
        </button>
      </footer>
    </article>
  );
}

export {
  CatalogMapUnitList,
  type CatalogMapUnit,
  type CatalogMapUnitListProps,
} from "./unit-list";
