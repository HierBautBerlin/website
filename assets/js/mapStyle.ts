import { setWorkerUrl } from 'maplibre-gl';
import type { LayerSpecification, Map as MapLibreMap, StyleSpecification } from 'maplibre-gl';

// The worker is bundled separately by esbuild (see config/config.exs)
setWorkerUrl('/js/maplibre-gl-worker.bundle.js');

// Free vector tiles without an API key, see https://openfreemap.org
const LIGHT_STYLE = 'https://tiles.openfreemap.org/styles/liberty';
const DARK_STYLE = 'https://tiles.openfreemap.org/styles/dark';

// the background of the dark map, --map-bg-color in colors.scss
const DARK_BACKGROUND = '#15171a';

type Paint = Record<string, unknown>;

// The dark style is made for data on top of it, its streets and names are
// almost invisible. Lighter here, so people still find their street. The keys
// are the ids of the layers in DARK_STYLE.
const DARK_PAINT: Record<string, Paint> = {
  background: { 'background-color': DARK_BACKGROUND },
  water: { 'fill-color': '#1c2633' },
  waterway: { 'line-color': '#1c2633' },
  landuse_park: { 'fill-color': '#18221c' },
  // the pattern is missing in the sprite of the style, so woods (the Tiergarten)
  // weren't drawn at all
  landcover_wood: { 'fill-color': '#18221c', 'fill-opacity': 0.8, 'fill-pattern': undefined },
  building: { 'fill-color': '#1e2024', 'fill-outline-color': '#2a2d32' },
  road_area_pier: { 'fill-color': DARK_BACKGROUND },
  road_pier: { 'line-color': DARK_BACKGROUND },
  highway_path: { 'line-color': '#2a2d32' },
  highway_minor: { 'line-color': '#303338' },
  highway_major_casing: { 'line-color': '#3f4349' },
  highway_major_inner: { 'line-color': '#34373c' },
  highway_major_subtle: { 'line-color': '#34373c' },
  highway_motorway_casing: { 'line-color': '#464a50' },
  highway_motorway_inner: { 'line-color': '#3a3e44' },
  highway_motorway_subtle: { 'line-color': '#34373c' },
  railway: { 'line-color': '#3a3d42' },
  railway_minor: { 'line-color': '#3a3d42' },
  railway_transit: { 'line-color': '#3a3d42' },
  railway_dashline: { 'line-color': DARK_BACKGROUND },
  railway_minor_dashline: { 'line-color': DARK_BACKGROUND },
  railway_transit_dashline: { 'line-color': DARK_BACKGROUND },
  highway_name_other: { 'text-color': '#a3a8ae', 'text-halo-color': DARK_BACKGROUND },
  highway_name_motorway: { 'text-color': '#a3a8ae' },
  water_name: { 'text-color': '#7b91a8', 'text-halo-color': DARK_BACKGROUND },
};

// districts, neighbourhoods and cities
const DARK_PLACE_PAINT: Paint = { 'text-color': '#b6babf', 'text-halo-color': 'rgba(21, 23, 26, 0.85)' };

const darkPaint = (id: string): Paint | undefined => DARK_PAINT[id] || (id.startsWith('place_') ? DARK_PLACE_PAINT : undefined);

// undefined in the paint removes a property
const repaint = (layers: LayerSpecification[], paintFor: (id: string) => Paint | undefined): LayerSpecification[] => (
  layers.map((layer) => {
    const paint = paintFor(layer.id);
    if (!paint) return layer;

    const merged = Object.entries({ ...layer.paint, ...paint }).filter(([, value]) => value !== undefined);
    return { ...layer, paint: Object.fromEntries(merged) } as LayerSpecification;
  })
);

// The site follows the color scheme of the operating system (colors.scss)
const DARK_QUERY = '(prefers-color-scheme: dark)';

export const darkMode = (): boolean => window.matchMedia?.(DARK_QUERY).matches ?? false;

export type ColorSchemeOptions = {
  // ids of the sources the page added to the map, they and their layers are
  // moved over to the other style
  sources: string[],
  // paint of those layers that depends on the color scheme, by layer id
  paint?: (dark: boolean) => Record<string, Paint>,
};

// Gives the map the light or the dark style and switches it when the color
// scheme of the system changes. The map is created without a style for this.
// Returns a function that stops following (call it before map.remove()).
export const followColorScheme = (map: MapLibreMap, { sources, paint }: ColorSchemeOptions): (() => void) => {
  // The light style uses icons its sprite doesn't have (office, sports_centre,
  // bicycle_parking, ...). They were never drawn, but every one of them logged a
  // warning. An empty image keeps the console quiet, the label is drawn as before.
  map.setMissingStyleImageResolver((id) => {
    if (!map.hasImage(id)) map.addImage(id, { width: 1, height: 1, data: new Uint8Array(4) });
  });

  const apply = () => {
    const dark = darkMode();
    const ownPaint = paint?.(dark) || {};

    map.setStyle(dark ? DARK_STYLE : LIGHT_STYLE, {
      // previous is undefined for the first style, there is nothing to move yet
      transformStyle: (previous: StyleSpecification | undefined, next: StyleSpecification) => {
        const ownSources = Object.fromEntries(
          Object.entries(previous?.sources || {}).filter(([id]) => sources.includes(id)),
        );
        const ownLayers = (previous?.layers || [])
          .filter((layer) => 'source' in layer && typeof layer.source === 'string' && sources.includes(layer.source));
        const layers = dark ? repaint(next.layers, darkPaint) : next.layers;

        return {
          ...next,
          sources: { ...next.sources, ...ownSources },
          layers: [...layers, ...repaint(ownLayers, (id) => ownPaint[id])],
        };
      },
    });
  };

  apply();

  const query = window.matchMedia?.(DARK_QUERY);
  query?.addEventListener('change', apply);
  return () => query?.removeEventListener('change', apply);
};
