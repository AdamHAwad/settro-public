"use client";

import { useState } from "react";
import Link from "next/link";
import { formatPhoneNumber, formatDate, formatCurrency, cn } from "@/lib/utils";
import { useRestaurantTimeZone } from "@/components/RestaurantTimeZoneProvider";
import { Search, Users, DollarSign, ShoppingBag, Calendar, Star, ChevronRight } from "lucide-react";
import type { CustomerWithStats } from "@/app/(dashboard)/customers/page";
import { ContactAvatar } from "./ContactAvatar";
import type { MessageChannel } from "@/lib/conversations";

interface CustomersListProps {
  customers: CustomerWithStats[];
}

function getCustomerChannel(customer: CustomerWithStats): MessageChannel {
  if (customer.phone_e164.startsWith("facebook:") || customer.facebook_user_id) {
    return "facebook";
  }
  if (customer.phone_e164.startsWith("instagram:") || customer.instagram_user_id) {
    return "instagram";
  }
  return "sms";
}

function getCustomerDisplayName(customer: CustomerWithStats): string {
  const channel = getCustomerChannel(customer);

  if (customer.name) return customer.name;
  if (channel === "facebook" && customer.facebook_user_id) {
    return `FB User (...${customer.facebook_user_id.slice(-4)})`;
  }
  if (channel === "instagram" && customer.instagram_user_id) {
    return `IG User (...${customer.instagram_user_id.slice(-4)})`;
  }
  return formatPhoneNumber(customer.phone_e164);
}

function getCustomerSubtitle(customer: CustomerWithStats): string | null {
  const channel = getCustomerChannel(customer);

  if (channel === "sms") {
    return customer.name ? formatPhoneNumber(customer.phone_e164) : null;
  }
  if (channel === "facebook" && customer.facebook_user_id) {
    return `ID: ${customer.facebook_user_id}`;
  }
  if (channel === "instagram" && customer.instagram_user_id) {
    return `ID: ${customer.instagram_user_id}`;
  }
  return customer.name ? formatPhoneNumber(customer.phone_e164) : null;
}

export function CustomersList({ customers }: CustomersListProps) {
  const restaurantTimeZone = useRestaurantTimeZone();
  const [searchQuery, setSearchQuery] = useState("");

  const filteredCustomers = customers.filter((customer) => {
    const matchesSearch =
      !searchQuery ||
      customer.name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      customer.phone_e164.includes(searchQuery) ||
      customer.facebook_user_id?.includes(searchQuery) ||
      customer.instagram_user_id?.includes(searchQuery);

    return matchesSearch;
  });

  // Calculate summary stats
  const totalCustomers = customers.length;
  const totalRevenue = customers.reduce((sum, c) => sum + c.totalSpentCents, 0);
  const totalOrders = customers.reduce((sum, c) => sum + c.completedOrders, 0);
  const avgOrderValue = totalOrders > 0 ? totalRevenue / totalOrders : 0;

  return (
    <div className="space-y-6">
      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="card">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-sm text-text-secondary">Total Customers</p>
              <p className="text-3xl font-bold text-text-primary mt-1">{totalCustomers}</p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-surface-light flex items-center justify-center text-primary">
              <Users className="w-5 h-5" />
            </div>
          </div>
        </div>

        <div className="card">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-sm text-text-secondary">Total Revenue</p>
              <p className="text-3xl font-bold text-text-primary mt-1">
                {formatCurrency(totalRevenue / 100)}
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-surface-light flex items-center justify-center text-success">
              <DollarSign className="w-5 h-5" />
            </div>
          </div>
        </div>

        <div className="card">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-sm text-text-secondary">Total Orders</p>
              <p className="text-3xl font-bold text-text-primary mt-1">{totalOrders}</p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-surface-light flex items-center justify-center text-warning">
              <ShoppingBag className="w-5 h-5" />
            </div>
          </div>
        </div>

        <div className="card">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-sm text-text-secondary">Avg Order Value</p>
              <p className="text-3xl font-bold text-text-primary mt-1">
                {formatCurrency(avgOrderValue / 100)}
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-surface-light flex items-center justify-center text-info">
              <Star className="w-5 h-5" />
            </div>
          </div>
        </div>
      </div>

      {/* Search and List */}
      <div className="card">
        {/* Search */}
        <div className="mb-6">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted" />
            <input
              type="text"
              placeholder="Search by name or phone..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="input pl-10"
            />
          </div>
        </div>

        {/* Table */}
        {filteredCustomers.length === 0 ? (
          <div className="text-center py-12">
            <Users className="w-12 h-12 text-text-muted mx-auto mb-4" />
            <p className="text-text-muted">
              {searchQuery ? "No customers found matching your search" : "No customers with orders yet"}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-border">
                  <th className="text-left py-3 px-4 text-sm font-medium text-text-secondary">Customer</th>
                  <th className="text-left py-3 px-4 text-sm font-medium text-text-secondary">Orders</th>
                  <th className="text-left py-3 px-4 text-sm font-medium text-text-secondary">Total Spent</th>
                  <th className="text-left py-3 px-4 text-sm font-medium text-text-secondary">Last Order</th>
                  <th className="text-left py-3 px-4 text-sm font-medium text-text-secondary">Favorites</th>
                  <th className="text-right py-3 px-4 text-sm font-medium text-text-secondary"></th>
                </tr>
              </thead>
              <tbody>
                {filteredCustomers.map((customer) => {
                  const subtitle = getCustomerSubtitle(customer);

                  return (
                    <tr
                      key={customer.id}
                      className="border-b border-border/50 hover:bg-surface-light/50 transition-colors"
                    >
                      <td className="py-4 px-4">
                        <div className="flex items-start gap-3">
                          <ContactAvatar
                            name={customer.name}
                            profilePictureUrl={customer.profile_picture_url}
                            size="sm"
                            channelBadge={getCustomerChannel(customer)}
                          />
                          <div>
                            <p className="font-medium text-text-primary">
                              {getCustomerDisplayName(customer)}
                            </p>
                            {subtitle && (
                              <p className="text-sm text-text-muted">
                                {subtitle}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-4 px-4">
                        <div className="flex items-center gap-2">
                          <ShoppingBag className="w-4 h-4 text-text-muted" />
                          <span className="text-text-primary">{customer.completedOrders}</span>
                          {customer.totalOrders > customer.completedOrders && (
                            <span className="text-xs text-text-muted">
                              ({customer.totalOrders} total)
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-4 px-4">
                        <span className="font-medium text-success">
                          {formatCurrency(customer.totalSpentCents / 100)}
                        </span>
                      </td>
                      <td className="py-4 px-4">
                        <div className="flex items-center gap-2 text-text-secondary">
                          <Calendar className="w-4 h-4" />
                          <span>{customer.lastOrderDate ? formatDate(customer.lastOrderDate, restaurantTimeZone) : "—"}</span>
                        </div>
                      </td>
                      <td className="py-4 px-4">
                        <div className="flex flex-wrap gap-1">
                          {customer.favoriteItems.length > 0 ? (
                            customer.favoriteItems.slice(0, 2).map((item, idx) => (
                              <span
                                key={idx}
                                className="badge badge-neutral text-xs"
                                title={`Ordered ${item.count} times`}
                              >
                                {item.name.length > 15 ? item.name.slice(0, 15) + "..." : item.name}
                              </span>
                            ))
                          ) : (
                            <span className="text-text-muted text-sm">—</span>
                          )}
                        </div>
                      </td>
                      <td className="py-4 px-4 text-right">
                        <Link
                          href={`/customers/${customer.id}`}
                          className={cn(
                            "inline-flex items-center gap-1 text-sm text-primary hover:text-primary/80 transition-colors"
                          )}
                        >
                          View
                          <ChevronRight className="w-4 h-4" />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
