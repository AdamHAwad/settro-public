"use client";

import dynamic from "next/dynamic";

export const OrdersOverTimeChart = dynamic(
  () =>
    import("./OrdersOverTimeChart").then((mod) => mod.OrdersOverTimeChart),
  { ssr: false }
);

export const RevenueOverTimeChart = dynamic(
  () =>
    import("./RevenueOverTimeChart").then((mod) => mod.RevenueOverTimeChart),
  { ssr: false }
);

export const ConversionFunnelChart = dynamic(
  () =>
    import("./ConversionFunnelChart").then((mod) => mod.ConversionFunnelChart),
  { ssr: false }
);

export const OrdersByDayChart = dynamic(
  () => import("./OrdersByDayChart").then((mod) => mod.OrdersByDayChart),
  { ssr: false }
);

export const OrdersByHourChart = dynamic(
  () => import("./OrdersByHourChart").then((mod) => mod.OrdersByHourChart),
  { ssr: false }
);

export const ResponseTimeChart = dynamic(
  () => import("./ResponseTimeChart").then((mod) => mod.ResponseTimeChart),
  { ssr: false }
);

export const OrderSourcesChart = dynamic(
  () => import("./OrderSourcesChart").then((mod) => mod.OrderSourcesChart),
  { ssr: false }
);

export const PopularItemsChart = dynamic(
  () => import("./PopularItemsChart").then((mod) => mod.PopularItemsChart),
  { ssr: false }
);

export const CustomerFeedbackChart = dynamic(
  () =>
    import("./CustomerFeedbackChart").then((mod) => mod.CustomerFeedbackChart),
  { ssr: false }
);

export const BusyHourPredictionsChart = dynamic(
  () =>
    import("./BusyHourPredictionsChart").then(
      (mod) => mod.BusyHourPredictionsChart
    ),
  { ssr: false }
);
