import { createAdminClient } from "@/lib/supabase/admin";
import Link from "next/link";
import { Search, Users, Store, Mail, Calendar, UserPlus } from "lucide-react";

interface UserRestaurant {
  id: string;
  user_id: string;
  role: string;
  created_at: string;
  restaurants: { id: string; name: string } | { id: string; name: string }[] | null;
}

async function getUsers(search?: string) {
  const supabase = createAdminClient();

  // Get all user_restaurants with restaurant info
  let query = supabase
    .from("user_restaurants")
    .select(`
      id,
      user_id,
      role,
      created_at,
      restaurants(id, name)
    `)
    .order("created_at", { ascending: false });

  const { data: userRestaurants } = await query;

  if (!userRestaurants) return [];

  // If search provided, filter
  let filtered = userRestaurants;
  if (search) {
    filtered = userRestaurants.filter((ur) => {
      const restaurant = Array.isArray(ur.restaurants)
        ? ur.restaurants[0]
        : ur.restaurants;
      return (
        ur.user_id.toLowerCase().includes(search.toLowerCase()) ||
        restaurant?.name?.toLowerCase().includes(search.toLowerCase())
      );
    });
  }

  return filtered as UserRestaurant[];
}

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<{ search?: string }>;
}) {
  const { search } = await searchParams;
  const users = await getUsers(search);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-text-primary">Users</h1>
          <p className="text-text-secondary mt-1">
            Manage users across all restaurants
          </p>
        </div>
        <div className="flex items-center gap-4">
          <span className="text-sm text-text-muted">{users.length} user(s)</span>
          <Link href="/admin/create-account" className="btn btn-primary">
            <UserPlus className="w-4 h-4 mr-2" />
            Create Account
          </Link>
        </div>
      </div>

      {/* Search */}
      <form className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-text-muted" />
        <input
          type="text"
          name="search"
          defaultValue={search}
          placeholder="Search by user ID or restaurant name..."
          className="input pl-10"
        />
      </form>

      {/* Users Table */}
      <div className="card overflow-hidden p-0">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-border bg-surface-light">
                <th className="text-left py-3 px-4 text-xs font-medium text-text-muted uppercase tracking-wider">
                  User ID
                </th>
                <th className="text-left py-3 px-4 text-xs font-medium text-text-muted uppercase tracking-wider">
                  Restaurant
                </th>
                <th className="text-left py-3 px-4 text-xs font-medium text-text-muted uppercase tracking-wider">
                  Role
                </th>
                <th className="text-left py-3 px-4 text-xs font-medium text-text-muted uppercase tracking-wider">
                  Joined
                </th>
                <th className="text-right py-3 px-4 text-xs font-medium text-text-muted uppercase tracking-wider">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {users.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-text-muted">
                    <Users className="w-8 h-8 mx-auto mb-2 opacity-50" />
                    <p>No users found</p>
                  </td>
                </tr>
              ) : (
                users.map((user) => {
                  const restaurant = Array.isArray(user.restaurants)
                    ? user.restaurants[0]
                    : user.restaurants;

                  return (
                    <tr
                      key={user.id}
                      className="hover:bg-surface-light/50 transition-colors"
                    >
                      <td className="py-4 px-4">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-xl bg-surface-light flex items-center justify-center">
                            <Mail className="w-5 h-5 text-primary" />
                          </div>
                          <div>
                            <p className="text-sm font-mono text-text-primary truncate max-w-[200px]">
                              {user.user_id}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-4 px-4">
                        {restaurant ? (
                          <Link
                            href={`/admin/restaurants/${restaurant.id}`}
                            className="flex items-center gap-2 text-sm text-text-secondary hover:text-primary"
                          >
                            <Store className="w-4 h-4" />
                            {restaurant.name}
                          </Link>
                        ) : (
                          <span className="text-text-muted text-sm">
                            No restaurant
                          </span>
                        )}
                      </td>
                      <td className="py-4 px-4">
                        <span className="badge badge-primary capitalize">
                          {user.role}
                        </span>
                      </td>
                      <td className="py-4 px-4">
                        <div className="flex items-center gap-2 text-sm text-text-muted">
                          <Calendar className="w-4 h-4" />
                          {new Date(user.created_at).toLocaleDateString()}
                        </div>
                      </td>
                      <td className="py-4 px-4 text-right">
                        {restaurant && (
                          <Link
                            href={`/admin/restaurants/${restaurant.id}`}
                            className="btn btn-ghost text-xs py-1.5 px-3"
                          >
                            View Restaurant
                          </Link>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Info note */}
      <div className="card bg-surface-light border-primary/20">
        <p className="text-sm text-text-secondary">
          <strong className="text-text-primary">Note:</strong> User
          authentication is managed by Supabase Auth. To reset passwords or
          manage user accounts directly, visit the{" "}
          <a
            href="https://supabase.com/dashboard"
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary hover:underline"
          >
            Supabase Dashboard
          </a>
          .
        </p>
      </div>
    </div>
  );
}
