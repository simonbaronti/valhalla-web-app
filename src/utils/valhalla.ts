import type { Profile } from '@/stores/common-store';
import { decode } from './polyline';
import { toast } from 'sonner';
import type {
  ActiveWaypoint,
  ActiveWaypoints,
  IsochronesRequestParams,
  Settings,
  Trip,
  ValhallaWarning,
} from '@/components/types';
import { getBaseUrl } from './base-url';

export const getValhallaUrl = () => getBaseUrl();

export const buildLocateRequest = (
  latLng: { lat: number; lng: number },
  profile: Profile
) => {
  let valhalla_profile = profile;
  if (profile === 'car') {
    valhalla_profile = 'auto';
  }
  return {
    costing: valhalla_profile,
    locations: [{ lat: latLng.lat, lon: latLng.lng }],
  };
};

export const buildHeightRequest = (latLngs: [number, number][]) => {
  const shape = [];
  for (const latLng of latLngs) {
    shape.push({ lat: latLng[0], lon: latLng[1] });
  }
  return {
    range: latLngs.length > 1,
    shape,
    id: 'valhalla_height',
  };
};

/**
 * The walking speed every pedestrian route is PLANNED at, in km/h.
 *
 * The Walking Speed slider sets the pace of a route's TIMES; it must not
 * change the line. Valhalla's pedestrian costing (3.5.1,
 * src/sif/pedestriancost.cc) costs in metres when `shortest` is on, but its
 * AStarCostFactor() still returns the speed factor, 3.6 / walking_speed s/m.
 * Below 3.6 km/h that A* estimate is larger than the real remaining metres,
 * so the search is no longer a shortest-path search: it turns greedy and
 * heads for each next waypoint. A trail saved at 1.3 km/h came back with
 * detours and U-turns that the same waypoints don't produce at 5.1 (Rosemoor
 * tour 217, 20 Nov 2026). 5.1 is Valhalla's default; any speed of 3.6 or more
 * gives the same, true shortest line. The slider's pace is applied to the
 * answer's times afterwards (rescaleRouteTimes).
 */
export const PLANNING_WALKING_SPEED_KMH = 5.1;

const requestCosting = (
  valhallaProfile: string,
  costing: Settings['costing']
) =>
  valhallaProfile === 'pedestrian'
    ? { ...costing, walking_speed: PLANNING_WALKING_SPEED_KMH }
    : { ...costing };

/**
 * The factor that turns times planned at PLANNING_WALKING_SPEED_KMH into
 * times at the slider's pace: 5.1 / pace for pedestrian routes, and 1 for
 * every other profile or a missing or unusable pace.
 */
export const paceFactor = (profile: string, walkingSpeed: unknown): number => {
  if (profile !== 'pedestrian') return 1;
  if (typeof walkingSpeed !== 'number' || !Number.isFinite(walkingSpeed)) {
    return 1;
  }
  if (walkingSpeed <= 0) return 1;
  return PLANNING_WALKING_SPEED_KMH / walkingSpeed;
};

const scaleTime = (t: number, factor: number) =>
  typeof t === 'number' && Number.isFinite(t)
    ? Math.round(t * factor * 1000) / 1000
    : t;

const rescaleTrip = (trip: Trip, factor: number) => {
  if (trip.summary) trip.summary.time = scaleTime(trip.summary.time, factor);
  for (const leg of trip.legs ?? []) {
    if (leg.summary) leg.summary.time = scaleTime(leg.summary.time, factor);
    for (const m of leg.maneuvers ?? []) m.time = scaleTime(m.time, factor);
  }
};

/**
 * Rescale a route answer's times (seconds) by `factor`: the trip's and each
 * leg's summary time and every maneuver's time, on the main route and its
 * alternates. Lengths, shapes and costs stay exactly as Valhalla sent them.
 * Times are rounded to 3 decimals, as Valhalla's are. The answer is changed
 * in place and returned. A factor of 1 leaves it untouched.
 */
export function rescaleRouteTimes<
  T extends { trip: Trip; alternates?: { trip: Trip }[] },
>(data: T, factor: number): T {
  if (factor === 1 || !Number.isFinite(factor) || factor <= 0) return data;
  rescaleTrip(data.trip, factor);
  for (const alt of data.alternates ?? []) {
    if (alt?.trip) rescaleTrip(alt.trip, factor);
  }
  return data;
}

export const buildDirectionsRequest = ({
  profile,
  activeWaypoints,
  settings,
  dateTime,
  language,
}: {
  profile: Profile;
  activeWaypoints: ActiveWaypoints;
  settings: Settings;
  dateTime: { type: number; value: string };
  language: string;
}) => {
  let valhalla_profile = profile;

  if (profile === 'car') {
    valhalla_profile = 'auto';
  }

  const req = {
    json: {
      costing: valhalla_profile,
      costing_options: {
        [valhalla_profile]: requestCosting(valhalla_profile, settings.costing),
      },
      exclude_polygons: settings.directions.exclude_polygons,
      locations: makeLocations(activeWaypoints),
      units: 'kilometers',
      alternates: settings.directions.alternates,
      id: 'valhalla_directions',
      language,
    },
  };

  if (dateTime.type > -1) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (req.json as any).date_time = dateTime;
  }
  return req;
};

export const buildOptimizedRouteRequest = ({
  profile,
  activeWaypoints,
  settings,
  language,
}: {
  profile: Profile;
  activeWaypoints: ActiveWaypoints;
  settings: Settings;
  language: string;
}) => {
  let valhalla_profile = profile;
  if (profile === 'car') {
    valhalla_profile = 'auto';
  }
  const req = {
    json: {
      costing: valhalla_profile,
      costing_options: {
        [valhalla_profile]: requestCosting(valhalla_profile, settings.costing),
      },
      locations: makeLocations(activeWaypoints),
      units: 'kilometers',
      id: 'valhalla_optimized_route',
      language,
    },
  };
  return req;
};

export const parseDirectionsGeometry = (data: {
  trip: { legs: { shape: string }[] };
}) => {
  const coordinates: number[][] = [];

  for (const feat of data.trip.legs) {
    coordinates.push(...decode(feat.shape, 6));
  }

  return coordinates;
};

export const buildIsochronesRequest = ({
  profile,
  center,
  settings,
  denoise,
  generalize,
  maxRange,
  interval,
}: IsochronesRequestParams) => {
  let valhalla_profile = profile;

  if (profile === 'car') {
    valhalla_profile = 'auto';
  }

  return {
    json: {
      polygons: true,
      denoise,
      generalize,
      show_locations: true,
      costing: valhalla_profile,
      costing_options: {
        [valhalla_profile]: { ...settings.costing },
      },
      contours: makeContours({ maxRange, interval }),
      locations: makeLocations([center as ActiveWaypoint]),
      units: 'kilometers',
      id: `valhalla_isochrones_lonlat_${center.displaylnglat.toString()}_range_${maxRange.toString()}_interval_${interval.toString()}`,
    },
  };
};

export const makeContours = ({
  maxRange,
  interval,
}: {
  maxRange: number;
  interval: number;
}) => {
  let contours = [];
  while (maxRange > 0) {
    contours.push({ time: maxRange });
    maxRange -= interval;
  }
  contours = contours.reverse();
  return contours;
};

/**
 * Per-location snap radius.
 *
 * Valhalla's default pedestrian snap is ~10 m. Every HypaMaps venue is a
 * managed property where waypoints are dropped on FEATURES — beds, trees,
 * lawns, viewpoints — that sit well back from the mapped path network. At the
 * default the snap fails and Valhalla returns
 *
 *   "Could not find candidate edge used for destination label"
 *
 * (it names the destination because the first and last waypoints are typed
 * `break`). In the CMS Tours & Trails editor that surfaces as a trail which
 * cannot be re-routed and therefore cannot be saved.
 *
 * 50 m is the value the viewer has used since it hit the same wall: probed
 * against Wisley's 136 POIs, the default failed on 57 of them and 50 m
 * succeeded on every one without snapping onto a path that does not serve the
 * point. Keeping the two clients on the same number means a trail that routes
 * in the editor also routes for the visitor.
 *
 * ?snap=<metres> overrides it so it can be dialled per venue without a
 * rebuild — same flag name as the viewer. Clamped to 200 m: beyond that
 * Valhalla starts snapping onto paths that genuinely do not serve the point.
 */
const DEFAULT_SNAP_RADIUS_M = 50;

export const snapRadius = (): number => {
  if (typeof window === 'undefined') return DEFAULT_SNAP_RADIUS_M;
  const v = parseFloat(
    new URLSearchParams(window.location.search).get('snap') ?? ''
  );
  return Number.isFinite(v) && v > 0 && v <= 200 ? v : DEFAULT_SNAP_RADIUS_M;
};

export const makeLocations = (waypoints: ActiveWaypoint[]) => {
  const radius = snapRadius();
  const locations = [];
  for (const [idx, waypoint] of waypoints.entries()) {
    const type = [0, waypoints.length - 1].includes(idx) ? 'break' : 'via';
    locations.push({
      lon: waypoint.displaylnglat[0],
      lat: waypoint.displaylnglat[1],
      type: type,
      radius: radius,
    });
  }

  return locations;
};

export function showValhallaWarnings(warnings?: ValhallaWarning[]) {
  if (!warnings?.length) return;
  for (const warning of warnings) {
    toast.warning(`Warning (code ${warning.code})`, {
      description: warning.text,
      position: 'bottom-center',
      duration: 5000,
      closeButton: true,
    });
  }
}
