"use client";

import { createContext, useContext, type ReactNode } from "react";

const RestaurantTimeZoneContext = createContext("UTC");

interface RestaurantTimeZoneProviderProps {
  children: ReactNode;
  timeZone: string | null | undefined;
}

export function RestaurantTimeZoneProvider({
  children,
  timeZone,
}: RestaurantTimeZoneProviderProps) {
  return (
    <RestaurantTimeZoneContext.Provider value={timeZone || "UTC"}>
      {children}
    </RestaurantTimeZoneContext.Provider>
  );
}

export function useRestaurantTimeZone(): string {
  return useContext(RestaurantTimeZoneContext);
}
