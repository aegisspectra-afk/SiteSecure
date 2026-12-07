import { useEffect, useRef, useState } from "react";
import { distanceMeters, isFiniteCoord } from "./geo";

/** Arrival radius — generous enough for GPS drift outside a building. */
export const AUTO_ARRIVE_RADIUS_M = 120;

export type AutoArriveStatus =
  | "idle"
  | "resolving"
  | "watching"
  | "arrived"
  | "denied"
  | "unavailable"
  | "no_coords";

/**
 * While a job is en_route, watch device GPS and fire onArrive once within radius of the site.
 * Manual «הגעה לאתר» remains available; this only automates the same transition.
 */
export function useAutoArriveOnSite({
  enabled,
  siteLat,
  siteLng,
  online,
  onArrive,
}: {
  enabled: boolean;
  siteLat?: number | null;
  siteLng?: number | null;
  online: boolean;
  onArrive: () => void;
}): { status: AutoArriveStatus; distanceM: number | null } {
  const [status, setStatus] = useState<AutoArriveStatus>("idle");
  const [distanceM, setDistanceM] = useState<number | null>(null);
  const firedRef = useRef(false);
  const onArriveRef = useRef(onArrive);
  onArriveRef.current = onArrive;

  useEffect(() => {
    firedRef.current = false;
    setDistanceM(null);
    if (!enabled) {
      setStatus("idle");
      return;
    }
    if (!online) {
      setStatus("unavailable");
      return;
    }
    if (!isFiniteCoord(siteLat) || !isFiniteCoord(siteLng)) {
      setStatus("no_coords");
      return;
    }
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setStatus("unavailable");
      return;
    }

    setStatus("watching");
    const target = { lat: siteLat, lng: siteLng };

    const onPos = (pos: GeolocationPosition) => {
      if (firedRef.current) return;
      const here = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      const meters = distanceMeters(here, target);
      setDistanceM(Math.round(meters));
      if (meters <= AUTO_ARRIVE_RADIUS_M) {
        firedRef.current = true;
        setStatus("arrived");
        onArriveRef.current();
      }
    };

    const onErr = (err: GeolocationPositionError) => {
      if (err.code === err.PERMISSION_DENIED) setStatus("denied");
      else setStatus("unavailable");
    };

    const watchId = navigator.geolocation.watchPosition(onPos, onErr, {
      enableHighAccuracy: true,
      maximumAge: 10_000,
      timeout: 20_000,
    });

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [enabled, online, siteLat, siteLng]);

  return { status, distanceM };
}
