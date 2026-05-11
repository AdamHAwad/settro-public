import { createAdminClient } from "@/lib/supabase/admin";
import type { OrderSourceData } from "@/components/charts/OrderSourcesChart";
import type { PopularItemData } from "@/components/charts/PopularItemsChart";
import type {
  FeedbackStats,
  FeedbackItem,
} from "@/components/charts/CustomerFeedbackChart";
import type {
  HeatmapCell,
  DayPrediction,
} from "@/components/charts/BusyHourPredictionsChart";
import {
  getDateRangeForTimeFrame,
  type TimeFrame,
} from "@/lib/dashboard/timeframe";

const MS_PER_HOUR = 60 * 60 * 1000;
const MS_PER_DAY = 24 * MS_PER_HOUR;

function getDateKeyInTimeZone(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const year = parts.find((p) => p.type === "year")?.value || "0000";
  const month = parts.find((p) => p.type === "month")?.value || "01";
  const day = parts.find((p) => p.type === "day")?.value || "01";
  return `${year}-${month}-${day}`;
}

function getHourKeyInTimeZone(date: Date, timeZone: string): string {
  const dateKey = getDateKeyInTimeZone(date, timeZone);
  const hourText = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "2-digit",
    hourCycle: "h23",
  }).format(date);
  return `${dateKey}T${hourText}`;
}

function getMonthKeyInTimeZone(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
  }).formatToParts(date);
  const year = parts.find((p) => p.type === "year")?.value || "0000";
  const month = parts.find((p) => p.type === "month")?.value || "01";
  return `${year}-${month}`;
}

function getEpochDayFromDateKey(dateKey: string): number {
  const [year, month, day] = dateKey.split("-").map((part) => Number.parseInt(part, 10));
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) {
    return 0;
  }
  return Math.floor(Date.UTC(year, month - 1, day) / MS_PER_DAY);
}

type TimeSeriesBucket = { key: string; label: string };

function buildTimeSeriesBuckets(timeFrame: TimeFrame, timeZone: string): TimeSeriesBucket[] {
  const now = new Date();
  const buckets: TimeSeriesBucket[] = [];

  const hourLabelFormatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    hour12: true,
  });
  const weekdayLabelFormatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
  });
  const monthDayLabelFormatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    month: "short",
    day: "numeric",
  });
  const monthLabelFormatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    month: "short",
  });

  switch (timeFrame) {
    case "1d": {
      for (let i = 23; i >= 0; i--) {
        const bucketDate = new Date(now.getTime() - i * MS_PER_HOUR);
        buckets.push({
          key: getHourKeyInTimeZone(bucketDate, timeZone),
          label: hourLabelFormatter.format(bucketDate),
        });
      }
      break;
    }
    case "7d": {
      for (let i = 6; i >= 0; i--) {
        const bucketDate = new Date(now.getTime() - i * MS_PER_DAY);
        buckets.push({
          key: getDateKeyInTimeZone(bucketDate, timeZone),
          label: weekdayLabelFormatter.format(bucketDate),
        });
      }
      break;
    }
    case "1m": {
      for (let i = 29; i >= 0; i--) {
        const bucketDate = new Date(now.getTime() - i * MS_PER_DAY);
        buckets.push({
          key: getDateKeyInTimeZone(bucketDate, timeZone),
          label: monthDayLabelFormatter.format(bucketDate),
        });
      }
      break;
    }
    case "1y": {
      for (let i = 11; i >= 0; i--) {
        const bucketDate = new Date(now);
        bucketDate.setMonth(bucketDate.getMonth() - i);
        buckets.push({
          key: getMonthKeyInTimeZone(bucketDate, timeZone),
          label: monthLabelFormatter.format(bucketDate),
        });
      }
      break;
    }
    case "all":
    default: {
      for (let i = 11; i >= 0; i--) {
        const bucketDate = new Date(now.getTime() - i * 7 * MS_PER_DAY);
        buckets.push({
          key: `wk-${11 - i}`,
          label: monthDayLabelFormatter.format(bucketDate),
        });
      }
      break;
    }
  }

  return buckets;
}

export async function getPopularItemsData(
  restaurantId: string,
  timeFrame: TimeFrame
): Promise<{ byCount: PopularItemData[]; byRevenue: PopularItemData[] }> {
  const supabase = createAdminClient();
  const { start, previousStart, previousEnd } = getDateRangeForTimeFrame(timeFrame);

  // Get order items for completed orders in current period
  let currentQuery = supabase
    .from("order_items")
    .select(
      `
      item_name,
      quantity,
      total_price_cents,
      orders!inner(restaurant_id, status, completed_at)
    `
    )
    .eq("orders.restaurant_id", restaurantId)
    .eq("orders.status", "completed");

  if (start) {
    currentQuery = currentQuery.gte("orders.completed_at", start.toISOString());
  }

  const { data: currentItems } = await currentQuery;

  // Get order items for previous period (for trend calculation)
  let previousItems: typeof currentItems = [];
  if (previousStart && previousEnd) {
    const { data } = await supabase
      .from("order_items")
      .select(
        `
        item_name,
        quantity,
        total_price_cents,
        orders!inner(restaurant_id, status, completed_at)
      `
      )
      .eq("orders.restaurant_id", restaurantId)
      .eq("orders.status", "completed")
      .gte("orders.completed_at", previousStart.toISOString())
      .lte("orders.completed_at", previousEnd.toISOString());
    previousItems = data || [];
  }

  // Aggregate current period data
  const currentAggregated: Record<string, { count: number; revenue: number }> = {};
  (currentItems || []).forEach((item) => {
    const name = item.item_name;
    if (!currentAggregated[name]) {
      currentAggregated[name] = { count: 0, revenue: 0 };
    }
    currentAggregated[name].count += item.quantity;
    currentAggregated[name].revenue += (item.total_price_cents || 0) / 100;
  });

  // Aggregate previous period data
  const previousAggregated: Record<string, { count: number; revenue: number }> = {};
  (previousItems || []).forEach((item) => {
    const name = item.item_name;
    if (!previousAggregated[name]) {
      previousAggregated[name] = { count: 0, revenue: 0 };
    }
    previousAggregated[name].count += item.quantity;
    previousAggregated[name].revenue += (item.total_price_cents || 0) / 100;
  });

  // Calculate trends and build result arrays
  const calculateTrend = (
    current: number,
    previous: number
  ): { trend: "up" | "down" | "stable"; trendPercent: number } => {
    if (previous === 0) {
      if (current > 0) return { trend: "up", trendPercent: 100 };
      return { trend: "stable", trendPercent: 0 };
    }
    const percentChange = Math.round(((current - previous) / previous) * 100);
    if (percentChange > 5) return { trend: "up", trendPercent: Math.abs(percentChange) };
    if (percentChange < -5) return { trend: "down", trendPercent: Math.abs(percentChange) };
    return { trend: "stable", trendPercent: 0 };
  };

  const allItems: PopularItemData[] = Object.entries(currentAggregated).map(([name, data]) => {
    const prevData = previousAggregated[name] || { count: 0, revenue: 0 };
    const { trend, trendPercent } = calculateTrend(data.count, prevData.count);
    return {
      name,
      count: data.count,
      revenue: data.revenue,
      trend,
      trendPercent,
    };
  });

  // Sort by count and take top 10
  const byCount = [...allItems].sort((a, b) => b.count - a.count).slice(0, 10);

  // Sort by revenue and take top 10
  const byRevenue = [...allItems].sort((a, b) => b.revenue - a.revenue).slice(0, 10);

  return { byCount, byRevenue };
}

export async function getCustomerFeedbackData(
  restaurantId: string,
  timeFrame: TimeFrame
): Promise<{ stats: FeedbackStats; recentFeedback: FeedbackItem[] }> {
  const supabase = createAdminClient();
  const { start } = getDateRangeForTimeFrame(timeFrame);

  // Get all feedback for the period
  let feedbackQuery = supabase
    .from("order_feedback")
    .select(`
      id,
      rating,
      comment,
      created_at,
      contacts(name),
      orders(customer_name)
    `)
    .eq("restaurant_id", restaurantId)
    .order("created_at", { ascending: false });

  if (start) {
    feedbackQuery = feedbackQuery.gte("created_at", start.toISOString());
  }

  const { data: feedbackData } = await feedbackQuery;

  // Calculate stats
  const ratings = (feedbackData || []).map((f) => f.rating);
  const totalFeedback = ratings.length;
  const averageRating = totalFeedback > 0
    ? ratings.reduce((sum, r) => sum + r, 0) / totalFeedback
    : 0;

  // Calculate rating distribution
  const ratingCounts = [0, 0, 0, 0, 0]; // Index 0 = 1 star, Index 4 = 5 stars
  ratings.forEach((r) => {
    ratingCounts[r - 1]++;
  });

  const ratingDistribution = ratingCounts.map((count, index) => ({
    stars: index + 1,
    count,
    percentage: totalFeedback > 0 ? Math.round((count / totalFeedback) * 100) : 0,
  }));

  // Get recent feedback (last 10)
  const recentFeedback: FeedbackItem[] = (feedbackData || []).slice(0, 10).map((f) => {
    // Handle joined contacts relation
    const contactsData = f.contacts as { name: string | null }[] | { name: string | null } | null;
    const contact = Array.isArray(contactsData) ? contactsData[0] : contactsData;

    // Handle joined orders relation
    const ordersData = f.orders as { customer_name: string | null }[] | { customer_name: string | null } | null;
    const order = Array.isArray(ordersData) ? ordersData[0] : ordersData;

    return {
      id: f.id,
      rating: f.rating,
      comment: f.comment,
      customerName: order?.customer_name || contact?.name || null,
      createdAt: f.created_at,
    };
  });

  return {
    stats: {
      averageRating,
      totalFeedback,
      ratingDistribution,
    },
    recentFeedback,
  };
}

export async function getBusyHourPredictionsData(
  restaurantId: string,
  timeFrame: TimeFrame,
  timeZone = "UTC"
): Promise<{
  heatmapData: HeatmapCell[];
  predictions: DayPrediction[];
  busiestDay: { day: string; orders: number } | null;
  busiestHour: { hour: string; orders: number } | null;
}> {
  const supabase = createAdminClient();
  const { start } = getDateRangeForTimeFrame(timeFrame);

  // Get all completed orders with timestamps
  let query = supabase
    .from("orders")
    .select("completed_at")
    .eq("restaurant_id", restaurantId)
    .eq("status", "completed")
    .not("completed_at", "is", null);

  if (start) {
    query = query.gte("completed_at", start.toISOString());
  }

  const { data: orders } = await query;

  if (!orders || orders.length === 0) {
    return {
      heatmapData: [],
      predictions: [],
      busiestDay: null,
      busiestHour: null,
    };
  }

  // Build heatmap: aggregate orders by day of week (0=Mon, 6=Sun) and hour (0-23)
  const heatmapCounts: Record<string, number> = {};
  const dayTotals: number[] = [0, 0, 0, 0, 0, 0, 0]; // Mon-Sun
  const hourTotals: number[] = Array(24).fill(0);

  const dayNames = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const weekdayFormatter = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short" });
  const hourFormatter = new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", hourCycle: "h23" });

  orders.forEach((order) => {
    const date = new Date(order.completed_at);
    const weekday = weekdayFormatter.format(date); // Mon..Sun
    const dayIndex = Math.max(0, dayNames.indexOf(weekday)); // fallback to Mon=0 if unknown

    const hourText = hourFormatter.format(date);
    const parsedHour = Number.parseInt(hourText, 10);
    const hour = Number.isFinite(parsedHour) && parsedHour >= 0 && parsedHour <= 23 ? parsedHour : 0;

    const key = `${dayIndex}-${hour}`;
    heatmapCounts[key] = (heatmapCounts[key] || 0) + 1;
    dayTotals[dayIndex]++;
    hourTotals[hour]++;
  });

  // Find max for intensity calculation
  const maxCount = Math.max(...Object.values(heatmapCounts), 1);

  // Build heatmap data
  const heatmapData: HeatmapCell[] = [];
  for (let dayIndex = 0; dayIndex < 7; dayIndex++) {
    for (let hour = 0; hour < 24; hour++) {
      const key = `${dayIndex}-${hour}`;
      const orderCount = heatmapCounts[key] || 0;
      heatmapData.push({
        dayIndex,
        hour,
        orderCount,
        intensity: orderCount / maxCount,
      });
    }
  }

  // Find busiest day
  const busiestDayIndex = dayTotals.indexOf(Math.max(...dayTotals));
  const busiestDay =
    dayTotals[busiestDayIndex] > 0
      ? { day: dayNames[busiestDayIndex], orders: dayTotals[busiestDayIndex] }
      : null;

  // Find busiest hour
  const busiestHourIndex = hourTotals.indexOf(Math.max(...hourTotals));
  const formatHour = (h: number) => {
    const ampm = h >= 12 ? "PM" : "AM";
    const displayHour = h === 0 ? 12 : h > 12 ? h - 12 : h;
    return `${displayHour}${ampm}`;
  };
  const busiestHour =
    hourTotals[busiestHourIndex] > 0
      ? { hour: formatHour(busiestHourIndex), orders: hourTotals[busiestHourIndex] }
      : null;

  // Generate 7-day predictions based on historical day-of-week averages
  // Calculate how many weeks of data we have for each day
  const weeksOfData = Math.max(1, Math.ceil(orders.length / 7 / 7)); // rough estimate
  const avgOrdersByDay = dayTotals.map((total) =>
    Math.round(total / Math.max(1, weeksOfData))
  );

  const predictions: DayPrediction[] = [];
  const now = Date.now();
  const dateKeyFormatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });

  for (let i = 0; i < 7; i++) {
    const futureDate = new Date(now + i * 24 * 60 * 60 * 1000);
    const weekday = weekdayFormatter.format(futureDate);
    const dayIndex = Math.max(0, dayNames.indexOf(weekday));

    // Confidence based on data volume for that day
    const dayOrderCount = dayTotals[dayIndex];
    let confidence: "high" | "medium" | "low";
    if (dayOrderCount >= 10) {
      confidence = "high";
    } else if (dayOrderCount >= 5) {
      confidence = "medium";
    } else {
      confidence = "low";
    }

    predictions.push({
      date: dateKeyFormatter.format(futureDate),
      dayName: dayNames[dayIndex],
      predictedOrders: avgOrdersByDay[dayIndex],
      confidence,
    });
  }

  return {
    heatmapData,
    predictions,
    busiestDay,
    busiestHour,
  };
}

export interface MissedCallRecoveryMetrics {
  totalMissedCalls: number;
  totalMissedCallsChange: number;
  convertedToOrders: number;
  convertedToOrdersChange: number;
  conversionRate: number;
  revenueRecovered: number;
  revenueRecoveredChange: number;
  avgTimeToOrder: number | null; // in minutes
  avgTimeToOrderChange: number | null;
  showComparison: boolean;
}

export async function getMissedCallRecoveryMetrics(
  restaurantId: string,
  timeFrame: TimeFrame
): Promise<MissedCallRecoveryMetrics> {
  const supabase = createAdminClient();
  const { start, previousStart, previousEnd } = getDateRangeForTimeFrame(timeFrame);

  // Get all missed call conversations with their orders for current period
  let currentQuery = supabase
    .from("conversations")
    .select(`
      id,
      created_at,
      orders(id, status, total_cents, completed_at)
    `)
    .eq("restaurant_id", restaurantId)
    .eq("last_trigger_source", "missed_call");

  if (start) {
    currentQuery = currentQuery.gte("created_at", start.toISOString());
  }

  const { data: currentConversations } = await currentQuery;

  // Calculate current period metrics
  const totalMissedCalls = currentConversations?.length || 0;

  let convertedToOrders = 0;
  let revenueRecovered = 0;
  const timesToOrder: number[] = [];

  (currentConversations || []).forEach((conv) => {
    const orders = conv.orders as { id: string; status: string; total_cents: number | null; completed_at: string | null }[] | null;
    if (orders && orders.length > 0) {
      // Check if any order was completed
      const completedOrders = orders.filter((o) => o.status === "completed");
      if (completedOrders.length > 0) {
        convertedToOrders++;
        // Sum revenue from all completed orders for this conversation
        completedOrders.forEach((order) => {
          revenueRecovered += order.total_cents || 0;
          // Calculate time from missed call to order completion
          if (order.completed_at) {
            const missedCallTime = new Date(conv.created_at).getTime();
            const orderTime = new Date(order.completed_at).getTime();
            const timeDiffMinutes = (orderTime - missedCallTime) / (1000 * 60);
            if (timeDiffMinutes > 0 && timeDiffMinutes < 24 * 60) {
              // Only count if order was within 24 hours
              timesToOrder.push(timeDiffMinutes);
            }
          }
        });
      }
    }
  });

  const avgTimeToOrder =
    timesToOrder.length > 0
      ? Math.round(timesToOrder.reduce((a, b) => a + b, 0) / timesToOrder.length)
      : null;

  // Get previous period metrics for comparison
  let totalMissedCallsPrevious = 0;
  let convertedToOrdersPrevious = 0;
  let revenueRecoveredPrevious = 0;
  const timesToOrderPrevious: number[] = [];

  if (previousStart && previousEnd) {
    const { data: previousConversations } = await supabase
      .from("conversations")
      .select(`
        id,
        created_at,
        orders(id, status, total_cents, completed_at)
      `)
      .eq("restaurant_id", restaurantId)
      .eq("last_trigger_source", "missed_call")
      .gte("created_at", previousStart.toISOString())
      .lte("created_at", previousEnd.toISOString());

    totalMissedCallsPrevious = previousConversations?.length || 0;

    (previousConversations || []).forEach((conv) => {
      const orders = conv.orders as { id: string; status: string; total_cents: number | null; completed_at: string | null }[] | null;
      if (orders && orders.length > 0) {
        const completedOrders = orders.filter((o) => o.status === "completed");
        if (completedOrders.length > 0) {
          convertedToOrdersPrevious++;
          completedOrders.forEach((order) => {
            revenueRecoveredPrevious += order.total_cents || 0;
            if (order.completed_at) {
              const missedCallTime = new Date(conv.created_at).getTime();
              const orderTime = new Date(order.completed_at).getTime();
              const timeDiffMinutes = (orderTime - missedCallTime) / (1000 * 60);
              if (timeDiffMinutes > 0 && timeDiffMinutes < 24 * 60) {
                timesToOrderPrevious.push(timeDiffMinutes);
              }
            }
          });
        }
      }
    });
  }

  const avgTimeToOrderPrevious =
    timesToOrderPrevious.length > 0
      ? Math.round(timesToOrderPrevious.reduce((a, b) => a + b, 0) / timesToOrderPrevious.length)
      : null;

  // Calculate percentage changes
  const totalMissedCallsChange =
    totalMissedCallsPrevious > 0
      ? Math.round(((totalMissedCalls - totalMissedCallsPrevious) / totalMissedCallsPrevious) * 100)
      : 0;

  const convertedToOrdersChange =
    convertedToOrdersPrevious > 0
      ? Math.round(((convertedToOrders - convertedToOrdersPrevious) / convertedToOrdersPrevious) * 100)
      : 0;

  const revenueRecoveredChange =
    revenueRecoveredPrevious > 0
      ? Math.round(((revenueRecovered - revenueRecoveredPrevious) / revenueRecoveredPrevious) * 100)
      : 0;

  const avgTimeToOrderChange =
    avgTimeToOrder !== null && avgTimeToOrderPrevious !== null && avgTimeToOrderPrevious > 0
      ? Math.round(((avgTimeToOrder - avgTimeToOrderPrevious) / avgTimeToOrderPrevious) * 100)
      : null;

  const conversionRate =
    totalMissedCalls > 0 ? Math.round((convertedToOrders / totalMissedCalls) * 100) : 0;

  return {
    totalMissedCalls,
    totalMissedCallsChange,
    convertedToOrders,
    convertedToOrdersChange,
    conversionRate,
    revenueRecovered: revenueRecovered / 100, // Convert cents to dollars
    revenueRecoveredChange,
    avgTimeToOrder,
    avgTimeToOrderChange,
    showComparison: timeFrame !== "all",
  };
}

export async function getOrderSourcesData(
  restaurantId: string,
  timeFrame: TimeFrame
): Promise<OrderSourceData[]> {
  const supabase = createAdminClient();
  const { start, end } = getDateRangeForTimeFrame(timeFrame);

  // Get completed orders. Do not use an inner join here: some completed orders may
  // not have a resolvable conversation relation (e.g., historical/manual rows).
  // Those should still count under "Other" instead of disappearing.
  let query = supabase
    .from("orders")
    .select("id, conversation_id, completed_at")
    .eq("restaurant_id", restaurantId)
    .eq("status", "completed")
    .not("completed_at", "is", null);

  if (start) {
    query = query.gte("completed_at", start.toISOString());
  }
  if (end) {
    query = query.lte("completed_at", end.toISOString());
  }

  const { data: orders } = await query;

  const conversationIds = Array.from(
    new Set((orders || []).map((order) => order.conversation_id).filter((id): id is string => Boolean(id)))
  );

  let conversationMap = new Map<string, { last_trigger_source: string | null; channel: string | null }>();
  if (conversationIds.length > 0) {
    const { data: conversations } = await supabase
      .from("conversations")
      .select("id, last_trigger_source, channel")
      .in("id", conversationIds);

    conversationMap = new Map(
      (conversations || []).map((conv) => [
        conv.id,
        { last_trigger_source: conv.last_trigger_source, channel: conv.channel },
      ])
    );
  }

  // Count orders by source
  const sourceCounts: Record<string, number> = {
    "Missed Call": 0,
    "SMS": 0,
    "Instagram": 0,
    "Facebook": 0,
    "Other": 0,
  };

  (orders || []).forEach((order) => {
    const conv = order.conversation_id ? conversationMap.get(order.conversation_id) : undefined;

    const triggerSource = conv?.last_trigger_source || null;
    const channel = conv?.channel || null;

    // Determine the source based on trigger and channel
    if (triggerSource === "missed_call") {
      sourceCounts["Missed Call"]++;
    } else if (channel === "instagram" || triggerSource === "inbound_instagram") {
      sourceCounts["Instagram"]++;
    } else if (channel === "facebook" || triggerSource === "inbound_facebook") {
      sourceCounts["Facebook"]++;
    } else if (channel === "sms" || triggerSource === "inbound_sms") {
      sourceCounts["SMS"]++;
    } else {
      sourceCounts["Other"]++;
    }
  });

  const totalOrders = Object.values(sourceCounts).reduce((sum, count) => sum + count, 0);

  // Build the result array
  const result: OrderSourceData[] = Object.entries(sourceCounts).map(([source, count]) => ({
    source,
    count,
    percentage: totalOrders > 0 ? Math.round((count / totalOrders) * 100) : 0,
  }));

  return result;
}

export async function getDashboardData(
  restaurantId: string,
  timeFrame: TimeFrame,
  timeZone = "UTC"
) {
  const supabase = createAdminClient();
  const { start, end, previousStart, previousEnd } = getDateRangeForTimeFrame(timeFrame);

  let missedCallsCurrentQuery = supabase
    .from("conversations")
    .select("*", { count: "exact", head: true })
    .eq("restaurant_id", restaurantId)
    .eq("last_trigger_source", "missed_call");
  if (start) {
    missedCallsCurrentQuery = missedCallsCurrentQuery.gte("created_at", start.toISOString());
  }

  let ordersCompletedCurrentQuery = supabase
    .from("orders")
    .select("*", { count: "exact", head: true })
    .eq("restaurant_id", restaurantId)
    .eq("status", "completed")
    .not("completed_at", "is", null);
  if (start) {
    ordersCompletedCurrentQuery = ordersCompletedCurrentQuery.gte("completed_at", start.toISOString());
  }
  if (end) {
    ordersCompletedCurrentQuery = ordersCompletedCurrentQuery.lte("completed_at", end.toISOString());
  }

  let revenueCurrentQuery = supabase
    .from("orders")
    .select("total_cents")
    .eq("restaurant_id", restaurantId)
    .eq("status", "completed");
  if (start) {
    revenueCurrentQuery = revenueCurrentQuery.gte("completed_at", start.toISOString());
  }
  if (end) {
    revenueCurrentQuery = revenueCurrentQuery.lte("completed_at", end.toISOString());
  }

  let conversationsQuery = supabase
    .from("conversations")
    .select("id, last_order_status")
    .eq("restaurant_id", restaurantId);
  if (start) {
    conversationsQuery = conversationsQuery.gte("created_at", start.toISOString());
  }
  if (end) {
    conversationsQuery = conversationsQuery.lte("created_at", end.toISOString());
  }

  let inboundMessageQuery = supabase
    .from("events")
    .select("conversation_id")
    .eq("restaurant_id", restaurantId)
    .in("type", ["inbound_sms", "inbound_facebook", "inbound_instagram", "link_click"]);
  if (start) {
    inboundMessageQuery = inboundMessageQuery.gte("created_at", start.toISOString());
  }
  if (end) {
    inboundMessageQuery = inboundMessageQuery.lte("created_at", end.toISOString());
  }

  let reviewsCurrentQuery = supabase
    .from("review_requests")
    .select("*", { count: "exact", head: true })
    .eq("restaurant_id", restaurantId)
    .eq("platform", "google")
    .not("clicked_at", "is", null);
  if (start) {
    reviewsCurrentQuery = reviewsCurrentQuery.gte("clicked_at", start.toISOString());
  }
  if (end) {
    reviewsCurrentQuery = reviewsCurrentQuery.lte("clicked_at", end.toISOString());
  }

  let ordersTimeSeriesQuery = supabase
    .from("orders")
    .select("completed_at, total_cents")
    .eq("restaurant_id", restaurantId)
    .eq("status", "completed")
    .order("completed_at", { ascending: true });
  if (start) {
    ordersTimeSeriesQuery = ordersTimeSeriesQuery.gte("completed_at", start.toISOString());
  }

  const [
    missedCallsCurrentResult,
    missedCallsPreviousResult,
    ordersCompletedCurrentResult,
    ordersCompletedPreviousResult,
    revenueCurrentResult,
    revenuePreviousResult,
    conversationCohortResult,
    inboundMessagesResult,
    reviewsCurrentResult,
    reviewsPreviousResult,
    ordersTimeSeriesResult,
  ] = await Promise.all([
    missedCallsCurrentQuery,
    previousStart && previousEnd
      ? supabase
          .from("conversations")
          .select("*", { count: "exact", head: true })
          .eq("restaurant_id", restaurantId)
          .eq("last_trigger_source", "missed_call")
          .gte("created_at", previousStart.toISOString())
          .lte("created_at", previousEnd.toISOString())
      : Promise.resolve({ count: 0 }),
    ordersCompletedCurrentQuery,
    previousStart && previousEnd
      ? supabase
          .from("orders")
          .select("*", { count: "exact", head: true })
          .eq("restaurant_id", restaurantId)
          .eq("status", "completed")
          .not("completed_at", "is", null)
          .gte("completed_at", previousStart.toISOString())
          .lte("completed_at", previousEnd.toISOString())
      : Promise.resolve({ count: 0 }),
    revenueCurrentQuery,
    previousStart && previousEnd
      ? supabase
          .from("orders")
          .select("total_cents")
          .eq("restaurant_id", restaurantId)
          .eq("status", "completed")
          .gte("completed_at", previousStart.toISOString())
          .lte("completed_at", previousEnd.toISOString())
      : Promise.resolve({ data: [] as Array<{ total_cents: number | null }> }),
    conversationsQuery,
    inboundMessageQuery,
    reviewsCurrentQuery,
    previousStart && previousEnd
      ? supabase
          .from("review_requests")
          .select("*", { count: "exact", head: true })
          .eq("restaurant_id", restaurantId)
          .eq("platform", "google")
          .not("clicked_at", "is", null)
          .gte("clicked_at", previousStart.toISOString())
          .lte("clicked_at", previousEnd.toISOString())
      : Promise.resolve({ count: 0 }),
    ordersTimeSeriesQuery,
  ]);

  const missedCallsCurrent = missedCallsCurrentResult.count || 0;
  const missedCallsPrevious = missedCallsPreviousResult.count || 0;
  const ordersCompletedCurrent = ordersCompletedCurrentResult.count || 0;
  const ordersCompletedPrevious = ordersCompletedPreviousResult.count || 0;

  const currentOrders = revenueCurrentResult.data || [];
  const revenueCurrent = currentOrders.reduce(
    (sum, order) => sum + (order.total_cents || 0),
    0
  );
  const previousOrders = revenuePreviousResult.data || [];
  const revenuePrevious = previousOrders.reduce(
    (sum, order) => sum + (order.total_cents || 0),
    0
  );

  const conversationCohort = conversationCohortResult.data || [];
  const cohortConversationIds = conversationCohort
    .map((conv) => conv.id)
    .filter((id): id is string => Boolean(id));
  const cohortConversationIdSet = new Set(cohortConversationIds);
  const totalConversations = cohortConversationIds.length;

  const conversationsWithInboundMessages = inboundMessagesResult.data || [];
  const uniqueConversationsWithResponse = new Set(
    conversationsWithInboundMessages
      .map((event) => event.conversation_id)
      .filter((id): id is string => id !== null && cohortConversationIdSet.has(id))
  ).size;

  const responseRate =
    totalConversations > 0
      ? Math.min(100, Math.round((uniqueConversationsWithResponse / totalConversations) * 100))
      : 0;

  const missedCallsChange =
    missedCallsPrevious > 0
      ? Math.round(((missedCallsCurrent - missedCallsPrevious) / missedCallsPrevious) * 100)
      : 0;

  const ordersCompletedChange =
    ordersCompletedPrevious > 0
      ? Math.round(((ordersCompletedCurrent - ordersCompletedPrevious) / ordersCompletedPrevious) * 100)
      : 0;

  const revenueChange =
    revenuePrevious > 0
      ? Math.round(((revenueCurrent - revenuePrevious) / revenuePrevious) * 100)
      : 0;

  const reviewsCurrent = reviewsCurrentResult.count || 0;
  const reviewsPrevious = reviewsPreviousResult.count || 0;
  const fiveStarGoogleReviewsChange =
    reviewsPrevious > 0
      ? Math.round(((reviewsCurrent - reviewsPrevious) / reviewsPrevious) * 100)
      : 0;

  const ordersTimeSeries = ordersTimeSeriesResult.data || [];

  // Aggregate orders and revenue by time bucket using the restaurant/user timezone.
  const timeSeriesBuckets = buildTimeSeriesBuckets(timeFrame, timeZone);
  const timeSeriesKeyToIndex = new Map<string, number>();
  timeSeriesBuckets.forEach((bucket, index) => {
    timeSeriesKeyToIndex.set(bucket.key, index);
  });

  const ordersOverTime: { date: string; orders: number }[] = timeSeriesBuckets.map((bucket) => ({
    date: bucket.label,
    orders: 0,
  }));
  const revenueOverTime: { date: string; revenue: number }[] = timeSeriesBuckets.map((bucket) => ({
    date: bucket.label,
    revenue: 0,
  }));

  const todayEpochDay = getEpochDayFromDateKey(getDateKeyInTimeZone(new Date(), timeZone));
  (ordersTimeSeries || []).forEach((order) => {
    if (!order.completed_at) return;

    const orderDate = new Date(order.completed_at);
    let bucketIndex = -1;

    if (timeFrame === "1d") {
      bucketIndex = timeSeriesKeyToIndex.get(getHourKeyInTimeZone(orderDate, timeZone)) ?? -1;
    } else if (timeFrame === "7d" || timeFrame === "1m") {
      bucketIndex = timeSeriesKeyToIndex.get(getDateKeyInTimeZone(orderDate, timeZone)) ?? -1;
    } else if (timeFrame === "1y") {
      bucketIndex = timeSeriesKeyToIndex.get(getMonthKeyInTimeZone(orderDate, timeZone)) ?? -1;
    } else {
      const orderEpochDay = getEpochDayFromDateKey(getDateKeyInTimeZone(orderDate, timeZone));
      const dayDiff = todayEpochDay - orderEpochDay;
      if (dayDiff >= 0) {
        const weekAge = Math.floor(dayDiff / 7);
        if (weekAge >= 0 && weekAge < 12) {
          bucketIndex = 11 - weekAge;
        }
      }
    }

    if (bucketIndex < 0 || bucketIndex >= ordersOverTime.length) return;

    ordersOverTime[bucketIndex].orders += 1;
    revenueOverTime[bucketIndex].revenue += (order.total_cents || 0) / 100;
  });

  // Conversion funnel data (all stages derived from the same conversation cohort).
  // Stage 1: Total Conversations (base)
  const funnelTotalConversations = totalConversations || 0;

  // Stage 2: Engaged (customer action in the cohort: inbound message or link click)
  const funnelEngaged = Math.min(uniqueConversationsWithResponse, funnelTotalConversations);

  // Stage 3: Order Started (cohort conversations that progressed beyond "none")
  const orderStartedRaw = (conversationCohort || []).filter(
    (conv) => conv.last_order_status && conv.last_order_status !== "none"
  ).length;
  const funnelOrderStarted = Math.min(orderStartedRaw, funnelEngaged);

  // Stage 4: Completed (cohort conversations whose latest order status is done)
  const completedRaw = (conversationCohort || []).filter(
    (conv) => conv.last_order_status === "done"
  ).length;
  const funnelCompleted = Math.min(completedRaw, funnelOrderStarted);

  // Build funnel data with percentages (base is total conversations)
  const maxFunnelValue = Math.max(funnelTotalConversations, 1); // Avoid division by zero
  const conversionFunnel = [
    {
      stage: "Conversations",
      count: funnelTotalConversations,
      percentage: funnelTotalConversations > 0 ? 100 : 0,
    },
    {
      stage: "Engaged",
      count: funnelEngaged,
      percentage: Math.round((funnelEngaged / maxFunnelValue) * 100),
    },
    {
      stage: "Order Started",
      count: funnelOrderStarted || 0,
      percentage: Math.round(((funnelOrderStarted || 0) / maxFunnelValue) * 100),
    },
    {
      stage: "Completed",
      count: funnelCompleted,
      percentage: Math.round((funnelCompleted / maxFunnelValue) * 100),
    },
  ];

  // Orders by day of week in restaurant/user timezone
  const dayOrder = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
  const ordersByDayCount: Record<(typeof dayOrder)[number], number> = {
    Mon: 0,
    Tue: 0,
    Wed: 0,
    Thu: 0,
    Fri: 0,
    Sat: 0,
    Sun: 0,
  };
  const weekdayFormatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
  });

  (ordersTimeSeries || []).forEach((order) => {
    if (!order.completed_at) return;
    const day = weekdayFormatter.format(new Date(order.completed_at)) as (typeof dayOrder)[number];
    if (day in ordersByDayCount) {
      ordersByDayCount[day] += 1;
    }
  });

  const ordersByDay = dayOrder.map((day) => ({ day, orders: ordersByDayCount[day] }));

  // Orders by hour of day in restaurant/user timezone
  const ordersByHourCount = Array(24).fill(0);
  const hourFormatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    hourCycle: "h23",
  });

  (ordersTimeSeries || []).forEach((order) => {
    if (!order.completed_at) return;
    const hourText = hourFormatter.format(new Date(order.completed_at));
    const hour = Number.parseInt(hourText, 10);
    if (Number.isFinite(hour) && hour >= 0 && hour <= 23) {
      ordersByHourCount[hour]++;
    }
  });

  const ordersByHour = ordersByHourCount.map((count, hour) => {
    const ampm = hour >= 12 ? "PM" : "AM";
    const displayHour = hour === 0 ? 12 : hour > 12 ? hour - 12 : hour;
    return {
      hour: `${displayHour}${ampm}`,
      orders: count,
    };
  });

  return {
    missedCalls: missedCallsCurrent,
    missedCallsChange,
    ordersCompleted: ordersCompletedCurrent,
    ordersCompletedChange,
    revenue: revenueCurrent / 100, // Convert cents to dollars
    revenueChange,
    fiveStarGoogleReviews: reviewsCurrent,
    fiveStarGoogleReviewsChange,
    responseRate,
    showComparison: timeFrame !== "all",
    ordersOverTime,
    revenueOverTime,
    conversionFunnel,
    ordersByDay,
    ordersByHour,
  };
}

export async function getSocialConnectionData(restaurantId: string) {
  const supabase = createAdminClient();

  // Get restaurant's social connection info
  const { data: restaurant } = await supabase
    .from("restaurants")
    .select("facebook_page_id, instagram_account_id")
    .eq("id", restaurantId)
    .single();

  // Get conversation counts by channel
  const { count: facebookConversations } = await supabase
    .from("conversations")
    .select("*", { count: "exact", head: true })
    .eq("restaurant_id", restaurantId)
    .eq("channel", "facebook");

  const { count: instagramConversations } = await supabase
    .from("conversations")
    .select("*", { count: "exact", head: true })
    .eq("restaurant_id", restaurantId)
    .eq("channel", "instagram");

  // Get last inbound message timestamp for Facebook
  const { data: lastFacebookMessage } = await supabase
    .from("events")
    .select("created_at")
    .eq("restaurant_id", restaurantId)
    .eq("type", "inbound_facebook")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  // Get last inbound message timestamp for Instagram
  const { data: lastInstagramMessage } = await supabase
    .from("events")
    .select("created_at")
    .eq("restaurant_id", restaurantId)
    .eq("type", "inbound_instagram")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  return {
    facebook: {
      isConnected: !!restaurant?.facebook_page_id,
      pageId: restaurant?.facebook_page_id || null,
      totalConversations: facebookConversations || 0,
      lastMessageAt: lastFacebookMessage?.created_at || null,
    },
    instagram: {
      isConnected: !!restaurant?.instagram_account_id,
      pageId: restaurant?.instagram_account_id || null,
      totalConversations: instagramConversations || 0,
      lastMessageAt: lastInstagramMessage?.created_at || null,
    },
  };
}

export type DashboardData = Awaited<ReturnType<typeof getDashboardData>>;
export type SocialConnectionData = Awaited<ReturnType<typeof getSocialConnectionData>>;
export type PopularItemsData = Awaited<ReturnType<typeof getPopularItemsData>>;
export type CustomerFeedbackData = Awaited<ReturnType<typeof getCustomerFeedbackData>>;
export type BusyHourPredictionsData = Awaited<ReturnType<typeof getBusyHourPredictionsData>>;
