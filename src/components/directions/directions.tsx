import { useCallback, useEffect, useRef } from 'react';

import { Waypoints } from './waypoints/waypoint-list';

import { SettingsFooter } from '@/components/settings-footer';
import { DateTimePicker } from '@/components/date-time-picker';
import { Separator } from '@/components/ui/separator';

import { useCommonStore } from '@/stores/common-store';
import type { ParsedDirectionsGeometry } from '@/components/types';
import { Button } from '@/components/ui/button';
import { MapPinPlus, MapPinXInside } from 'lucide-react';
import { RouteCard } from './route-card';
import { parseUrlParams } from '@/utils/parse-url-params';
import { isValidCoordinates } from '@/utils/geom';
import { useNavigate } from '@tanstack/react-router';
import { useDirectionsStore, MAX_WAYPOINTS } from '@/stores/directions-store';
import {
  useDirectionsQuery,
  useReverseGeocodeDirections,
} from '@/hooks/use-directions-queries';
import { useOptimizedRouteQuery } from '@/hooks/use-optimized-route-query';
import { Sparkles } from 'lucide-react';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { isEmbedMode } from '@/utils/embed-mode';
import { SliderSetting } from '@/components/ui/slider-setting';

export const DirectionsControl = () => {
  const waypoints = useDirectionsStore((state) => state.waypoints);
  const results = useDirectionsStore((state) => state.results);
  const addEmptyWaypointToEnd = useDirectionsStore(
    (state) => state.addEmptyWaypointToEnd
  );
  const clearWaypoints = useDirectionsStore((state) => state.clearWaypoints);
  const clearRoutes = useDirectionsStore((state) => state.clearRoutes);
  const initialUrlParams = useRef(parseUrlParams());
  const urlParamsProcessed = useRef(false);
  const navigate = useNavigate({ from: '/$activeTab' });
  const updateDateTime = useCommonStore((state) => state.updateDateTime);
  const dateTime = useCommonStore((state) => state.dateTime);
  const settings = useCommonStore((state) => state.settings);
  const updateSettings = useCommonStore((state) => state.updateSettings);
  const { refetch: refetchDirections } = useDirectionsQuery();
  const { reverseGeocode } = useReverseGeocodeDirections();
  const { optimizeRoute, isPending: isOptimizing } = useOptimizedRouteQuery();
  const isOptimized = useDirectionsStore((state) => state.isOptimized);
  const activeRouteIndex = useDirectionsStore(
    (state) => state.activeRouteIndex
  );
  const setActiveRouteIndex = useDirectionsStore(
    (state) => state.setActiveRouteIndex
  );

  useEffect(() => {
    if (urlParamsProcessed.current) return;

    const wpsParam = initialUrlParams.current.wps;

    if (wpsParam) {
      const coordinates = wpsParam.split(',').map(Number);

      for (let i = 0; i < coordinates.length; i += 2) {
        const lng = coordinates[i]!;
        const lat = coordinates[i + 1]!;

        if (!isValidCoordinates(lat, lng) || isNaN(lng) || isNaN(lat)) continue;

        const index = i / 2;
        reverseGeocode(lng, lat, index, { isPermalink: true });
      }
      refetchDirections();
    }

    urlParamsProcessed.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const wps: number[] = [];

    for (const wp of waypoints) {
      for (const result of wp.geocodeResults) {
        if (result.selected && result.sourcelnglat) {
          wps.push(result.sourcelnglat[0], result.sourcelnglat[1]);
        }
      }
    }

    navigate({
      search: (prev) => ({
        ...prev,
        wps: wps.length > 0 ? wps.join(',') : undefined,
      }),
      replace: true,
    });
  }, [waypoints, navigate]);

  const handleDateTimeChange = useCallback(
    (field: 'type' | 'value', value: string) => {
      updateDateTime(field, value);
      refetchDirections();
    },
    [updateDateTime, refetchDirections]
  );

  const handleAddWaypoint = useCallback(() => {
    addEmptyWaypointToEnd();
  }, [addEmptyWaypointToEnd]);

  const handleRemoveWaypoints = useCallback(() => {
    clearWaypoints();
    clearRoutes();
  }, [clearWaypoints, clearRoutes]);

  const activeWaypointsCount = waypoints.filter((wp) =>
    wp.geocodeResults.some((r) => r.selected)
  ).length;

  return (
    <>
      <div className="flex flex-col gap-3 border rounded-md p-2">
        <Waypoints />
        <div className="flex flex-col gap-2">
          <Button
            variant="outline"
            onClick={handleAddWaypoint}
            data-testid="add-waypoint-button"
            className="w-full shrink"
            disabled={waypoints.length >= MAX_WAYPOINTS}
            title={
              waypoints.length >= MAX_WAYPOINTS
                ? `Routes are limited to ${MAX_WAYPOINTS} waypoints`
                : undefined
            }
          >
            <MapPinPlus className="size-5" />
            Add Waypoint
            {waypoints.length >= MAX_WAYPOINTS - 5 && (
              <span className="text-muted-foreground text-xs">
                {waypoints.length}/{MAX_WAYPOINTS}
              </span>
            )}
          </Button>
          <Button
            variant="destructive-outline"
            onClick={handleRemoveWaypoints}
            data-testid="reset-waypoints-button"
            className="w-full shrink"
            disabled={
              waypoints.length < 3 && waypoints.every((wp) => !wp.userInput)
            }
          >
            <MapPinXInside className="size-5" />
            Reset Waypoints
          </Button>
        </div>
        {!isEmbedMode && (
          <Tooltip open={activeWaypointsCount >= 4 ? false : undefined}>
            <TooltipTrigger asChild>
              <span>
                <Button
                  variant="outline"
                  onClick={() => optimizeRoute()}
                  disabled={
                    activeWaypointsCount < 4 || isOptimizing || isOptimized
                  }
                  className="w-full"
                >
                  <Sparkles className="size-4" />
                  Optimize Route
                </Button>
              </span>
            </TooltipTrigger>
            <TooltipContent>
              <p>You should have at least 4 waypoints to optimize the route</p>
            </TooltipContent>
          </Tooltip>
        )}

        {isEmbedMode && (
          <div className="flex flex-col gap-2">
            <Separator />
            <SliderSetting
              id="walking_speed"
              label="Walking Speed"
              description="Walking speed in km/h"
              min={0.5}
              max={25}
              step={0.1}
              value={(settings.walking_speed as number) ?? 5.1}
              unit="km/h"
              onValueChange={(values) => {
                updateSettings('walking_speed', values[0] ?? 5.1);
              }}
              onValueCommit={() => refetchDirections()}
              onInputChange={(values) => {
                let value = values[0] ?? 5.1;
                if (isNaN(value)) value = 0.5;
                value = Math.max(0.5, Math.min(value, 25));
                updateSettings('walking_speed', value);
                refetchDirections();
              }}
            />
          </div>
        )}

        {!isEmbedMode && (
          <>
            <DateTimePicker
              type={dateTime.type}
              value={dateTime.value}
              onChange={handleDateTimeChange}
            />
            <Separator />
            <SettingsFooter />
          </>
        )}
      </div>
      {results.data && (
        <div>
          <h3 className="font-bold mb-2">Directions</h3>
          <div className="flex flex-col gap-3">
            <RouteCard
              data={results.data}
              index={0}
              isActive={activeRouteIndex === 0}
              onSelect={() => setActiveRouteIndex(0)}
            />
            {results.data.alternates?.map((alternate, index) => (
              <RouteCard
                data={alternate as ParsedDirectionsGeometry}
                key={alternate.id}
                index={index + 1}
                isActive={activeRouteIndex === index + 1}
                onSelect={() => setActiveRouteIndex(index + 1)}
              />
            ))}
          </div>
        </div>
      )}
    </>
  );
};
