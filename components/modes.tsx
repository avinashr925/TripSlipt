import { Bike, Bus, Car, Footprints, Plane, TrainFront } from "lucide-react";
import type { Mode } from "@/lib/types";

export const MODE_ICON: Record<Mode, typeof Car> = {
  car_cab: Car, bus: Bus, train: TrainFront, flight: Plane, bike: Bike, walk: Footprints,
};
export const MODE_COLOR: Record<Mode, string> = {
  car_cab: "#6366f1", bus: "#f59e0b", train: "#0ea5e9", flight: "#ec4899", bike: "#10b981", walk: "#64748b",
};
export function ModeIcon({ mode, className = "h-4 w-4" }: { mode: Mode; className?: string }) {
  const I = MODE_ICON[mode];
  return <I className={className} />;
}
