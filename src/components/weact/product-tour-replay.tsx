"use client";

import { Compass } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TOUR_START_EVENT } from "@/lib/product-tour";

export function TourReplayButton() {
  return (
    <Button
      type="button"
      variant="outline"
      onClick={() => window.dispatchEvent(new Event(TOUR_START_EVENT))}
    >
      <Compass aria-hidden="true" />
      Ulangi tur
    </Button>
  );
}
