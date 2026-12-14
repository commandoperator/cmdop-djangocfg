import type { Camera, CatalogMarker } from "../types";

export type ExampleHome = {
  id: string;
  name: string;
  area: string;
  price: string;
  beds: number;
  baths: number;
  unit?: { label: string; sizeSqm?: number; floor?: number };
  image?: string;
  pin?: CatalogMarker;
};
export type ExampleMarket = {
  name: string;
  overview: Camera;
  areas: Record<string, Camera>;
  homes: ExampleHome[];
  preview?: boolean;
  projectNames?: Record<string, string>;
  minimumBeds?: number;
  filters?: string;
};

function pin(
  id: string,
  group: string,
  latitude: number,
  longitude: number,
  label: string,
): CatalogMarker {
  return { id, group, latitude, longitude, label, count: 1 };
}

export const bahamas: ExampleMarket = {
  name: "Bahamas",
  overview: { latitude: 24.85, longitude: -77.55, zoom: 7 },
  areas: {
    "New Providence": { latitude: 25.025, longitude: -77.34, zoom: 11 },
  },
  filters: "Buy · House · Up to USD 500,000",
  minimumBeds: 4,
  homes: [
    {
      id: "winton",
      name: "Winton Heights",
      area: "New Providence",
      price: "USD 321,000",
      beds: 4,
      baths: 2,
      image: "/fixtures/catalog-map/winton-heights.jpg",
      pin: pin("winton", "east", 25.035, -77.27, "$321k"),
    },
    {
      id: "regency",
      name: "Regency Park",
      area: "New Providence",
      price: "USD 285,000",
      beds: 4,
      baths: 3,
      image: "/fixtures/catalog-map/regency-park.jpg",
      pin: pin("regency", "central", 25.025, -77.32, "$285k"),
    },
  ],
};

export const bali: ExampleMarket = {
  name: "Bali",
  overview: { latitude: -8.52, longitude: 115.17, zoom: 10 },
  areas: {
    Ubud: { latitude: -8.5, longitude: 115.262, zoom: 13 },
    Canggu: { latitude: -8.647, longitude: 115.138, zoom: 13 },
  },
  homes: [
    {
      id: "garden",
      name: "Ubud Garden Villa",
      area: "Ubud",
      price: "IDR 12,750,000,000",
      beds: 3,
      baths: 3,
      image: "/fixtures/ubud-garden.webp",
      pin: pin("garden", "ubud-north", -8.495, 115.262, "Rp12.75B"),
    },
    {
      id: "terrace",
      name: "Ubud Terrace Villa",
      area: "Ubud",
      price: "Price on request",
      beds: 2,
      baths: 2,
    },
    {
      id: "courtyard",
      name: "Canggu Courtyard",
      area: "Canggu",
      price: "IDR 8,400,000,000",
      beds: 2,
      baths: 2,
      pin: pin("courtyard", "canggu", -8.647, 115.138, "Rp8.4B"),
    },
  ],
};

export const bangkok: ExampleMarket = {
  name: "Bangkok",
  projectNames: { courtyard: "Siam Courtyard" },
  overview: { latitude: 13.742, longitude: 100.547, zoom: 13 },
  areas: {
    Siam: { latitude: 13.743, longitude: 100.54, zoom: 14 },
    Lumphini: { latitude: 13.735, longitude: 100.553, zoom: 14 },
  },
  homes: [
    {
      id: "siam-a",
      unit: { label: "Unit A", sizeSqm: 32, floor: 6 },
      name: "Siam Courtyard · Unit A",
      area: "Siam",
      price: "THB 3,100,000",
      beds: 1,
      baths: 1,
      pin: pin("siam-a", "courtyard", 13.743, 100.54, "฿3.1M"),
    },
    {
      id: "siam-b",
      unit: { label: "Unit B", sizeSqm: 48, floor: 12 },
      name: "Siam Courtyard · Unit B",
      area: "Siam",
      price: "THB 3,600,000",
      beds: 2,
      baths: 1,
      pin: pin("siam-b", "courtyard", 13.743, 100.54, "฿3.6M"),
    },
    {
      id: "park",
      name: "Lumphini Park Apartment",
      area: "Lumphini",
      price: "THB 5,200,000",
      beds: 2,
      baths: 2,
      pin: pin("park", "park", 13.735, 100.553, "฿5.2M"),
    },
  ],
};

export const bangkokSharedLocation: ExampleMarket = {
  ...bangkok,
  projectNames: { courtyard: "Siam Courtyard", residence: "Siam Residence" },
  homes: [
    ...bangkok.homes,
    {
      id: "siam-residence",
      unit: { label: "Unit 4", sizeSqm: 54 },
      name: "Siam Residence · Unit 4",
      area: "Siam",
      price: "THB 4,250,000",
      beds: 2,
      baths: 2,
      pin: pin("siam-residence", "residence", 13.743, 100.54, "฿4.25M"),
    },
  ],
};

export const miami: ExampleMarket = {
  name: "MiamiFolio",
  preview: true,
  overview: { latitude: 25.765, longitude: -80.196, zoom: 12 },
  areas: {
    Brickell: { latitude: 25.761, longitude: -80.194, zoom: 14 },
    "Downtown Miami": { latitude: 25.775, longitude: -80.192, zoom: 14 },
  },
  homes: [],
};
