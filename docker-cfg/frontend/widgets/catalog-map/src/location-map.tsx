import { CatalogMap } from "./catalog-map";

export type LocationMapProps = {
  /** A MapKit JS token bound to the page's origin (hand-issued). Wins over `tokenUrl`. */
  token?: string;
  /** Where to fetch short-lived tokens instead (django-cfg's `/cfg/maps/apple/token/`). */
  tokenUrl?: string;
  locale?: string;
  latitude: number;
  longitude: number;
  zoom: number;
  /** Text on the single marker; empty draws a dot. */
  label?: string;
  ariaLabel: string;
  className?: string;
};

const noop = () => undefined;

/**
 * One place on an Apple map: a property's market area or an office.
 *
 * The same renderer as the catalogue, so a page carries one map SDK. The
 * marker is not selectable; the camera stays where the caller put it until the
 * reader moves it.
 */
export function LocationMap({
  token,
  tokenUrl,
  locale,
  latitude,
  longitude,
  zoom,
  label = "",
  ariaLabel,
  className,
}: LocationMapProps) {
  return (
    <div className={className} role="group" aria-label={ariaLabel}>
      <CatalogMap
        token={token}
        tokenUrl={tokenUrl}
        locale={locale}
        initialCamera={{ latitude, longitude, zoom }}
        markers={[
          { id: "place", group: "place", latitude, longitude, label, count: 1 },
        ]}
        focusOnSelection={false}
        onPick={noop}
      />
    </div>
  );
}
