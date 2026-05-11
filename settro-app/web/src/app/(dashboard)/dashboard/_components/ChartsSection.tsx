import {
  BusyHourPredictionsChart,
  ConversionFunnelChart,
  CustomerFeedbackChart,
  OrderSourcesChart,
  OrdersByDayChart,
  OrdersByHourChart,
  OrdersOverTimeChart,
  PopularItemsChart,
  RevenueOverTimeChart,
} from "@/components/charts/LazyCharts";
import { SocialConnectionStatus } from "@/components/SocialConnectionStatus";
import type {
  BusyHourPredictionsData,
  CustomerFeedbackData,
  DashboardData,
  PopularItemsData,
  SocialConnectionData,
} from "../_lib/queries";
import type { OrderSourceData } from "@/components/charts/OrderSourcesChart";

interface ChartsSectionProps {
  hasPhone: boolean;
  dashboardData: DashboardData;
  socialData: SocialConnectionData;
  popularItemsData: PopularItemsData;
  feedbackData: CustomerFeedbackData;
  busyHourData: BusyHourPredictionsData;
  orderSourcesData: OrderSourceData[];
}

export function ChartsSection({
  hasPhone,
  dashboardData,
  socialData,
  popularItemsData,
  feedbackData,
  busyHourData,
  orderSourcesData,
}: ChartsSectionProps) {
  return (
    <>
      <SocialConnectionStatus
        facebook={socialData.facebook}
        instagram={socialData.instagram}
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <OrdersOverTimeChart data={dashboardData.ordersOverTime} />
        <RevenueOverTimeChart data={dashboardData.revenueOverTime} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <ConversionFunnelChart data={dashboardData.conversionFunnel} />
        <OrderSourcesChart
          data={
            hasPhone
              ? orderSourcesData
              : orderSourcesData.filter((source) => source.source !== "Missed Call")
          }
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <OrdersByDayChart data={dashboardData.ordersByDay} />
        <OrdersByHourChart data={dashboardData.ordersByHour} />
      </div>

      <CustomerFeedbackChart
        stats={feedbackData.stats}
        recentFeedback={feedbackData.recentFeedback}
      />

      <BusyHourPredictionsChart
        heatmapData={busyHourData.heatmapData}
        predictions={busyHourData.predictions}
        busiestDay={busyHourData.busiestDay}
        busiestHour={busyHourData.busiestHour}
      />

      <PopularItemsChart
        byCount={popularItemsData.byCount}
        byRevenue={popularItemsData.byRevenue}
      />
    </>
  );
}
